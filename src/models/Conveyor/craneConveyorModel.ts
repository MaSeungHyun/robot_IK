import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  type BufferAttribute as Attribute,
  type InterleavedBufferAttribute,
  type Material,
  type Object3D,
} from "three";
import { CRANE_CONVEYOR, CRANE_CONVEYOR_CAP_LENGTH, snapCraneConveyorLength } from "@/constants/craneConveyor";

/** 삼각형을 자를 최대 변 길이 (m). 끝면을 맞추되 롤러 단면은 왜곡하지 않는다. */
const SLICE_STEP = 0.06;
const ROTATE_TO_FLOW_Z = new Matrix4().makeRotationY(-Math.PI / 2);

type Vertex = number[][];
type Parts = { startCap: Group; endCap: Group; mid: Group };
const cache = new WeakMap<Object3D, Parts>();

/**
 * Keeps the band zMin..zMax of a non-indexed mesh (every attribute interpolated),
 * splitting triangles until no edge spans more than SLICE_STEP along z.
 */
function sliceBand(geometry: BufferGeometry, start: number, count: number, zMin: number, zMax: number) {
  const names = Object.keys(geometry.attributes);
  const attrs = names.map((n) => geometry.attributes[n] as Attribute | InterleavedBufferAttribute);
  const zOf = (v: Vertex) => v[names.indexOf("position")][2];
  const read = (i: number): Vertex => attrs.map((a) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k)));
  const mid = (a: Vertex, b: Vertex): Vertex => a.map((values, j) => values.map((value, k) => (value + b[j][k]) / 2));
  const out: Vertex[] = [];
  const stack: [Vertex, Vertex, Vertex, number][] = [];
  for (let i = start; i + 2 < start + count; i += 3) stack.push([read(i), read(i + 1), read(i + 2), 0]);
  while (stack.length) {
    const [a, b, c, depth] = stack.pop()!;
    const ab = Math.abs(zOf(a) - zOf(b)), bc = Math.abs(zOf(b) - zOf(c)), ca = Math.abs(zOf(c) - zOf(a));
    const longest = Math.max(ab, bc, ca), zs = [zOf(a), zOf(b), zOf(c)];
    if (Math.min(...zs) > zMax || Math.max(...zs) < zMin) continue;
    const centroid = (zs[0] + zs[1] + zs[2]) / 3;
    if (longest <= SLICE_STEP || depth > 16) { if (centroid >= zMin && centroid <= zMax) out.push(a, b, c); continue; }
    if (longest === ab) { const m = mid(a, b); stack.push([a, m, c, depth + 1], [m, b, c, depth + 1]); }
    else if (longest === bc) { const m = mid(b, c); stack.push([a, b, m, depth + 1], [a, m, c, depth + 1]); }
    else { const m = mid(c, a); stack.push([a, b, m, depth + 1], [m, b, c, depth + 1]); }
  }
  const result = new BufferGeometry();
  names.forEach((name, j) => {
    const size = attrs[j].itemSize, array = new Float32Array(out.length * size);
    out.forEach((v, i) => array.set(v[j], i * size));
    result.setAttribute(name, new BufferAttribute(array, size, false));
  });
  return result;
}

/** rail_condition.glb 메시를 월드로 구운 뒤 +X 흐름을 +Z 로 돌린다. */
function bakedMeshes(scene: Object3D): Mesh[] {
  const root = scene.clone(true);
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld).applyMatrix4(ROTATE_TO_FLOW_Z);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const copy = new Mesh(geometry, mesh.material);
    copy.castShadow = mesh.castShadow;
    copy.receiveShadow = mesh.receiveShadow;
    meshes.push(copy);
  });
  return meshes;
}

function extractBand(meshes: Mesh[], zMin: number, zMax: number): Group {
  const group = new Group();
  for (const mesh of meshes) {
    const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const total = source.attributes.position.count;
    const ranges = source.groups.length ? source.groups : [{ start: 0, count: total, materialIndex: 0 }];
    for (const range of ranges) {
      const geometry = sliceBand(source, range.start, Math.min(range.count, total - range.start), zMin, zMax);
      if (!geometry.attributes.position?.count) continue;
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const material = Array.isArray(mesh.material) ? (mesh.material[range.materialIndex ?? 0] as Material) : mesh.material;
      const part = new Mesh(geometry, material);
      part.castShadow = mesh.castShadow;
      part.receiveShadow = mesh.receiveShadow;
      group.add(part);
    }
  }
  return group;
}

function recenterX(group: Group) {
  group.updateMatrixWorld(true);
  let min = Infinity, max = -Infinity;
  group.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    if (!box) return;
    min = Math.min(min, box.min.x);
    max = Math.max(max, box.max.x);
  });
  if (!Number.isFinite(min) || !Number.isFinite(max)) return;
  const mid = (min + max) / 2;
  group.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.translate(-mid, 0, 0);
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  });
}

function translateZ(group: Group, dz: number) {
  group.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.translate(0, 0, dz);
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  });
}

function sliceGroup(source: Group, zMin: number, zMax: number): Group {
  const cut = new Group();
  source.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    const sourceGeom = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const total = sourceGeom.attributes.position.count;
    const geometry = sliceBand(sourceGeom, 0, total, zMin, zMax);
    if (!geometry.attributes.position?.count) return;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const part = new Mesh(geometry, mesh.material);
    part.castShadow = mesh.castShadow;
    part.receiveShadow = mesh.receiveShadow;
    cut.add(part);
  });
  return cut;
}

function partsFor(scene: Object3D): Parts {
  const cached = cache.get(scene);
  if (cached) return cached;
  const { sourceEnd, capInner, pitch, midCenter } = CRANE_CONVEYOR;
  const meshes = bakedMeshes(scene);
  const startCap = extractBand(meshes, capInner, sourceEnd);
  startCap.rotation.y = Math.PI;
  startCap.updateMatrixWorld(true);
  // 시작 끝단: 바깥 면이 z=0, 안쪽으로 +Z.
  startCap.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.applyMatrix4(mesh.matrixWorld);
    mesh.geometry.translate(0, 0, sourceEnd);
    mesh.position.set(0, 0, 0);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  });
  startCap.rotation.set(0, 0, 0);
  const endCap = extractBand(meshes, capInner, sourceEnd);
  // 종료 끝단: 바깥 면이 z=0, 안쪽으로 -Z.
  translateZ(endCap, -sourceEnd);
  const mid = extractBand(meshes, midCenter - pitch / 2, midCenter + pitch / 2);
  translateZ(mid, -midCenter);
  // 끝단·중간 모듈을 벨트 중심선(x=0)에 맞춘다.
  recenterX(startCap);
  recenterX(endCap);
  recenterX(mid);
  const parts = { startCap, endCap, mid };
  cache.set(scene, parts);
  return parts;
}

/**
 * rail_condition.glb 끝단+롤러로 길이가 `length` (0.1 m 단위) 인 크레인 입출고 컨베이어를 조립한다.
 * 반환 그룹의 원점은 바닥 중심, 흐름은 로컬 +Z, 길이는 [-L/2, L/2].
 */
export function buildCraneConveyor(scene: Object3D, length: number): Group {
  const L = snapCraneConveyorLength(length);
  const half = L / 2;
  const cap = CRANE_CONVEYOR_CAP_LENGTH;
  const pitch = CRANE_CONVEYOR.pitch;
  const { startCap, endCap, mid } = partsFor(scene);
  const root = new Group();
  const start = startCap.clone(true);
  start.position.z = -half;
  root.add(start);
  const end = endCap.clone(true);
  end.position.z = half;
  root.add(end);
  const midSpan = Math.max(0, L - 2 * cap);
  const count = Math.floor(midSpan / pitch + 1e-6);
  const leftover = midSpan - count * pitch;
  const midStart = -half + cap;
  for (let i = 0; i < count; i++) {
    const piece = mid.clone(true);
    piece.position.z = midStart + pitch * (i + 0.5);
    root.add(piece);
  }
  if (leftover > 1e-4) {
    // 남는 길이는 중간 모듈을 잘라 붙인다 (롤러를 늘리지 않음).
    const cut = sliceGroup(mid, -pitch / 2, -pitch / 2 + leftover);
    cut.position.z = midStart + count * pitch + pitch / 2;
    root.add(cut);
  }
  return root;
}

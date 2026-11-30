import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  type BufferAttribute as Attribute,
  type InterleavedBufferAttribute,
  type Material,
  type Object3D,
} from "three";
import { RAIL_IN_OUT_CONVEYOR, RAIL_IN_OUT_CAP_LENGTH, snapRailInOutLength } from "@/constants/railInOutConveyor";

type Vertex = number[][];
type Parts = { startCap: Group; endCap: Group; mid: Group };
const cache = new WeakMap<Object3D, Parts>();

/**
 * Neighbouring tiles / caps overlap by this much (m) so the screen-space silhouette
 * mask stays a solid union. The old centroid slice left a jagged gap of up to ~3 cm
 * at every joint, which the outline pass drew as a +++ crack along the belt.
 */
const SEAM_OVERLAP = 0.008;

function lerpVertex(a: Vertex, b: Vertex, t: number): Vertex {
  return a.map((values, j) => values.map((value, k) => value + (b[j][k] - value) * t));
}

function intersectZ(a: Vertex, b: Vertex, zOf: (v: Vertex) => number, plane: number): Vertex {
  const za = zOf(a), zb = zOf(b), denom = zb - za;
  const t = Math.abs(denom) < 1e-12 ? 0 : (plane - za) / denom;
  return lerpVertex(a, b, Math.min(1, Math.max(0, t)));
}

/** Keep the side of a convex polygon that satisfies `keep`. */
function clipPoly(poly: Vertex[], keep: (v: Vertex) => boolean, cut: (a: Vertex, b: Vertex) => Vertex): Vertex[] {
  if (!poly.length) return poly;
  const out: Vertex[] = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i], prev = poly[(i + poly.length - 1) % poly.length];
    const kc = keep(cur), kp = keep(prev);
    if (kc) {
      if (!kp) out.push(cut(prev, cur));
      out.push(cur);
    } else if (kp) {
      out.push(cut(prev, cur));
    }
  }
  return out;
}

/**
 * Keep the exact zMin..zMax slab of a non-indexed mesh (every attribute interpolated).
 * Triangles are clipped to the two planes so neighbouring tiles meet on a flat face
 * (no centroid zigzag, no open saw-tooth edge).
 */
function sliceBand(geometry: BufferGeometry, start: number, count: number, zMin: number, zMax: number) {
  const names = Object.keys(geometry.attributes);
  const attrs = names.map((n) => geometry.attributes[n] as Attribute | InterleavedBufferAttribute);
  const zOf = (v: Vertex) => v[names.indexOf("position")][2];
  const read = (i: number): Vertex => attrs.map((a) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k)));
  const out: Vertex[] = [];
  const keepMin = (v: Vertex) => zOf(v) >= zMin - 1e-9;
  const keepMax = (v: Vertex) => zOf(v) <= zMax + 1e-9;
  const cutMin = (a: Vertex, b: Vertex) => intersectZ(a, b, zOf, zMin);
  const cutMax = (a: Vertex, b: Vertex) => intersectZ(a, b, zOf, zMax);
  for (let i = start; i + 2 < start + count; i += 3) {
    let poly = [read(i), read(i + 1), read(i + 2)];
    const zs = poly.map(zOf);
    if (Math.min(...zs) > zMax || Math.max(...zs) < zMin) continue;
    poly = clipPoly(poly, keepMin, cutMin);
    poly = clipPoly(poly, keepMax, cutMax);
    for (let k = 1; k + 1 < poly.length; k++) out.push(poly[0], poly[k], poly[k + 1]);
  }
  const result = new BufferGeometry();
  names.forEach((name, j) => {
    const size = attrs[j].itemSize, array = new Float32Array(out.length * size);
    out.forEach((v, i) => array.set(v[j], i * size));
    result.setAttribute(name, new BufferAttribute(array, size, false));
  });
  return result;
}

/** rail_in_out.glb 메시를 월드로 구운다 (이미 로컬 +Z 흐름). */
function bakedMeshes(scene: Object3D): Mesh[] {
  const root = scene.clone(true);
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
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


type InOutParts = { start: Group; end: Group; mids: Group[]; leftover: Group };

function clearNoOutline(node: Object3D) {
  if (node.userData.noOutline) node.userData.noOutline = false;
  for (const child of node.children) clearNoOutline(child);
}

/** Hide unused pool tiles with `visible` only. Hidden nodes are already skipped by
 *  SelectionOutline; never leave `noOutline` set, or a later show would still be excluded
 *  if the outline list was collected while the tile was hidden. */
function setTileVisible(piece: Object3D, on: boolean) {
  piece.visible = on;
  if (on) clearNoOutline(piece);
}

const MID_POOL = Math.ceil((RAIL_IN_OUT_CONVEYOR.maxLength - 2 * RAIL_IN_OUT_CAP_LENGTH) / RAIL_IN_OUT_CONVEYOR.pitch) + 1;

function partsOf(root: Group): InOutParts | null {
  const cached = root.userData.inOutParts as InOutParts | undefined;
  if (cached?.start?.parent === root) return cached;
  const mids: Group[] = [];
  let start: Group | undefined, end: Group | undefined, leftover: Group | undefined;
  for (const child of root.children) {
    const part = child.userData.part;
    if (part === "startCap") start = child as Group;
    else if (part === "endCap") end = child as Group;
    else if (part === "mid") mids.push(child as Group);
    else if (part === "leftover") leftover = child as Group;
  }
  if (!start || !end || !leftover) return null;
  const next = { start, end, mids, leftover };
  root.userData.inOutParts = next;
  return next;
}

function partsFor(scene: Object3D): Parts {
  const cached = cache.get(scene);
  if (cached) return cached;
  const { sourceEnd, capInner, pitch, midCenter } = RAIL_IN_OUT_CONVEYOR;
  const meshes = bakedMeshes(scene);
  const startCap = extractBand(meshes, capInner - SEAM_OVERLAP, sourceEnd);
  startCap.rotation.y = Math.PI;
  startCap.updateMatrixWorld(true);
  // Start cap: outer face at z=0, inward along +Z.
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
  const endCap = extractBand(meshes, capInner - SEAM_OVERLAP, sourceEnd);
  // End cap: outer face at z=0, inward along -Z.
  translateZ(endCap, -sourceEnd);
  const mid = extractBand(meshes, midCenter - pitch / 2 - SEAM_OVERLAP, midCenter + pitch / 2 + SEAM_OVERLAP);
  translateZ(mid, -midCenter);
  recenterX(startCap);
  recenterX(endCap);
  recenterX(mid);
  const parts = { startCap, endCap, mid };
  cache.set(scene, parts);
  return parts;
}

/**
 * Build a reusable in/out conveyor once: two caps + a pool of mid tiles (and one leftover tile).
 * Geometries are extracted from the GLB a single time and shared. Changing length only updates
 * transforms (and leftover scale.z) — no slice, merge, or GPU buffer upload.
 */
export function createInOutConveyor(scene: Object3D): Group {
  const { startCap, endCap, mid } = partsFor(scene);
  const root = new Group();
  const start = startCap.clone(true);
  start.userData.part = "startCap";
  const end = endCap.clone(true);
  end.userData.part = "endCap";
  root.add(start, end);
  const mids: Group[] = [];
  for (let i = 0; i < MID_POOL; i++) {
    const piece = mid.clone(true);
    piece.userData.part = "mid";
    setTileVisible(piece, false);
    root.add(piece);
    mids.push(piece);
  }
  const leftover = mid.clone(true);
  leftover.userData.part = "leftover";
  setTileVisible(leftover, false);
  root.add(leftover);
  root.userData.inOutParts = { start, end, mids, leftover };
  layoutInOutConveyor(root, RAIL_IN_OUT_CONVEYOR.defaultLength);
  return root;
}

/**
 * Move the cached caps and mid tiles to match `length` (1 m snap). The leftover tile is
 * Z-scaled to fill the remainder so no geometry is sliced at layout time.
 * Origin stays at the belt centre, flow along local +Z, extents [-L/2, L/2].
 */
export function layoutInOutConveyor(root: Group, length: number): number {
  const L = snapRailInOutLength(length);
  const parts = partsOf(root);
  if (!parts) return L;
  const half = L / 2;
  const cap = RAIL_IN_OUT_CAP_LENGTH;
  const pitch = RAIL_IN_OUT_CONVEYOR.pitch;
  parts.start.position.set(0, 0, -half);
  parts.end.position.set(0, 0, half);
  const midSpan = Math.max(0, L - 2 * cap);
  const count = Math.min(parts.mids.length, Math.floor(midSpan / pitch + 1e-6));
  const leftoverLen = midSpan - count * pitch;
  const midStart = -half + cap;
  for (let i = 0; i < parts.mids.length; i++) {
    const piece = parts.mids[i];
    if (i < count) {
      setTileVisible(piece, true);
      piece.scale.set(1, 1, 1);
      piece.position.set(0, 0, midStart + pitch * (i + 0.5));
    } else {
      setTileVisible(piece, false);
    }
  }
  if (leftoverLen > 1e-4) {
    const scaleZ = leftoverLen / pitch;
    setTileVisible(parts.leftover, true);
    parts.leftover.scale.set(1, 1, scaleZ);
    parts.leftover.position.set(0, 0, midStart + count * pitch + leftoverLen / 2);
  } else {
    setTileVisible(parts.leftover, false);
    parts.leftover.scale.set(1, 1, 1);
  }
  return L;
}

/** Ghost / one-shot helper: create a pooled model and lay it out to `length`. */
export function buildInOutConveyor(scene: Object3D, length: number): Group {
  const root = createInOutConveyor(scene);
  layoutInOutConveyor(root, length);
  return root;
}

type InOutPreview = { layout: (length: number) => void };
const previews = new Map<string, InOutPreview>();

export function registerInOutPreview(id: string, preview: InOutPreview) {
  previews.set(id, preview);
}

export function unregisterInOutPreview(id: string) {
  previews.delete(id);
}

/** Imperative length preview used while dragging end handles (no React / store update). */
export function previewInOutConveyor(id: string, length: number) {
  previews.get(id)?.layout(length);
}

import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D } from "three";
import { ASRS_DEFAULTS as A } from "@/constants/asrsRack";
import { CRANE_DEFAULTS as C } from "@/constants/crane";
import type { RackSlot } from "@/constants/rack";
import type { CraneRig, Vec3 } from "@/domain/crane/craneRig";
import { asrsFrame } from "@/domain/rack/asrsLayout";
import { CRANE_NODES } from "@/domain/crane/rigNames";

/**
 * 스태커 크레인 · AS/RS 랙의 플레이스홀더 절차 모델 (실제 GLB 가 도착하기 전까지 쓴다).
 * GLB 와 **같은 이름의 노드**(구동 그룹 Crane_Travel/Carriage/Fork, empty Crane_*_point, Rack_B01_L01_point ...)를 가지므로
 * 모델이 바뀌어도 같은 추출기(models/StackerCrane/craneRigExtract.ts)가 그대로 읽는다 (docs/stacker-crane-design.md 9.5).
 * 지오메트리·재질은 모듈 공용(하나가 dispose 하지 않는다). userData.placeholder = true.
 */
const materials = {
  body: new MeshStandardMaterial({ color: C.bodyColor, roughness: 0.55, metalness: 0.35 }),
  frame: new MeshStandardMaterial({ color: C.frameColor, roughness: 0.5, metalness: 0.6 }),
  fork: new MeshStandardMaterial({ color: C.forkColor, roughness: 0.4, metalness: 0.7 }),
  rackFrame: new MeshStandardMaterial({ color: A.frameColor, roughness: A.roughness, metalness: A.metalness }),
  rackBeam: new MeshStandardMaterial({ color: A.beamColor, roughness: A.beamRoughness, metalness: A.beamMetalness }),
  rackLid: new MeshStandardMaterial({ color: A.lidColor, roughness: A.lidRoughness, metalness: A.lidMetalness }),
  rackDeck: new MeshStandardMaterial({ color: A.deckColor, roughness: A.deckRoughness, metalness: A.deckMetalness }),
};
const geometryCache = new Map<string, BoxGeometry>();
/** 같은 치수는 같은 지오메트리를 공유한다. */
function box(w: number, h: number, d: number) {
  const key = `${w.toFixed(3)}x${h.toFixed(3)}x${d.toFixed(3)}`;
  let geometry = geometryCache.get(key);
  if (!geometry) geometryCache.set(key, (geometry = new BoxGeometry(w, h, d)));
  return geometry;
}
function part(w: number, h: number, d: number, material: MeshStandardMaterial, x: number, y: number, z: number) {
  const mesh = new Mesh(box(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
/** 이름 있는 빈 노드 (상호작용 지점 / 구동 그룹). */
function node(name: string, at: Vec3) {
  const object = new Object3D();
  object.name = name;
  object.position.set(at.x, at.y, at.z);
  return object;
}
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

/** 스태커 크레인 플레이스홀더: 레일 + 주행 베이스 + 마스트 2기둥 + 캐리지 데크 + 포크 2갈래. rig 의 저장 자세 그대로. */
export function createPlaceholderCrane(rig: CraneRig): Group {
  const root = new Group();
  root.name = "StackerCrane";
  root.userData.placeholder = true;

  // 정적: 레일 두 줄 (주행 범위 + 베이스 길이).
  const range = Math.abs(rig.railEnd.z - rig.railStart.z), midZ = (rig.railEnd.z + rig.railStart.z) / 2;
  for (const side of [-1, 1]) root.add(part(C.railSize, C.railSize, range + C.baseSize.z, materials.frame, side * (C.baseSize.x / 2 - C.railSize), rig.railStart.y + C.railSize / 2, midZ));
  // 정적: 상호작용 지점 (루트 프레임).
  root.add(node(CRANE_NODES.railStart, rig.railStart), node(CRANE_NODES.railEnd, rig.railEnd));
  if (rig.pdIn) root.add(node(CRANE_NODES.pdIn, rig.pdIn));
  if (rig.pdOut) root.add(node(CRANE_NODES.pdOut, rig.pdOut));

  // 구동: 주행 그룹 (피벗 = 마스트 바닥 중심).
  const travel = node(CRANE_NODES.travel, rig.travelRest);
  const mastHeight = rig.mastTop.y - rig.travelRest.y + C.topClearance;
  travel.add(part(C.baseSize.x, C.baseSize.y, C.baseSize.z, materials.frame, 0, C.baseSize.y / 2, 0));
  for (const side of [-1, 1]) travel.add(part(C.mastSize, mastHeight, C.mastSize, materials.body, 0, mastHeight / 2, (side * C.mastSpacing) / 2));
  travel.add(node(CRANE_NODES.mastTop, sub(rig.mastTop, rig.travelRest)));

  // 구동: 캐리지 (피벗 = 포크 데크 윗면 중심, 저장 자세 = 최저).
  const carriage = node(CRANE_NODES.carriage, sub(rig.carriageRest, rig.travelRest));
  const deckThickness = 0.1;
  carriage.add(part(C.deckSize.x, deckThickness, C.deckSize.z, materials.body, 0, -deckThickness / 2, 0));
  const fork = node(CRANE_NODES.fork, { x: 0, y: 0, z: 0 });
  for (const side of [-1, 1]) fork.add(part(C.forkSize.x, C.forkSize.y, C.forkSize.z, materials.fork, 0, C.forkSize.y / 2, (side * C.forkGap) / 2));
  carriage.add(fork);
  const forkLocal = sub(rig.forkPoint, rig.carriageRest);
  carriage.add(node(CRANE_NODES.forkPoint, forkLocal));
  carriage.add(node(CRANE_NODES.forkReach, { x: forkLocal.x + rig.forkStroke, y: forkLocal.y, z: forkLocal.z }));
  travel.add(carriage);
  root.add(travel);
  return root;
}

/** AS/RS 랙 플레이스홀더: 기둥(InstancedMesh) + 단마다 앞뒤 빔·칸 바닥 + 상단 뚜껑 + 슬롯 empty (Rack_B01_L01_point). */
export function createPlaceholderAsrsRack(slots: readonly RackSlot[]): Group {
  const root = new Group();
  root.name = "Rack_AS";
  root.userData.placeholder = true;
  if (!slots.length) return root;
  const frame = asrsFrame(slots);
  const xs = [frame.front - A.postSize / 2, frame.back + A.postSize / 2];

  // 기둥: bay 경계마다 앞뒤 한 쌍.
  const zs = [...new Set(slots.map((s) => Math.round(s.z * 1000) / 1000))].sort((a, b) => a - b);
  const bounds = [zs[0] - A.bayPitch / 2, ...zs.slice(1).map((z, i) => (z + zs[i]) / 2), zs[zs.length - 1] + A.bayPitch / 2];
  const posts = new InstancedMesh(box(A.postSize, frame.height, A.postSize), materials.rackFrame, bounds.length * xs.length);
  const matrix = new Matrix4();
  let index = 0;
  for (const z of bounds) for (const x of xs) posts.setMatrixAt(index++, matrix.makeTranslation(x, frame.height / 2, z));
  posts.instanceMatrix.needsUpdate = true;
  posts.castShadow = posts.receiveShadow = true;
  root.add(posts);

  // 빔: 단마다 앞뒤 한 줄 (팔레트가 빔 윗면에 놓인다).
  const levelYs = [...new Set(slots.map((s) => Math.round(s.y * 1000) / 1000))].sort((a, b) => a - b);
  const length = frame.maxZ - frame.minZ;
  const midX = (frame.front + frame.back) / 2;
  const midZ = (frame.minZ + frame.maxZ) / 2;
  const spanX = frame.front - frame.back;
  for (const y of levelYs) for (const x of xs) root.add(part(A.beamDepth, A.beamHeight, length, materials.rackBeam, x, y - A.beamHeight / 2, midZ));

  // 칸 바닥: 슬롯마다 선반. 윗면을 slot.y(팔레트 밑면)보다 deckClearance 만큼 낮춰 z-fighting 을 피한다.
  const deckW = Math.max(0.2, A.slotDepth - A.deckInset);
  const deckD = Math.max(0.2, A.bayPitch - A.postSize - A.deckInset);
  const decks = new InstancedMesh(box(deckW, A.deckThickness, deckD), materials.rackDeck, slots.length);
  let deckIndex = 0;
  for (const slot of slots) {
    decks.setMatrixAt(deckIndex++, matrix.makeTranslation(slot.x, slot.y - A.deckClearance - A.deckThickness / 2, slot.z));
  }
  decks.instanceMatrix.needsUpdate = true;
  decks.castShadow = decks.receiveShadow = true;
  root.add(decks);

  // 상단 뚜껑. 칸 수에 맞춰 프레임 크기를 따른다. 라인 간판은 설정이 켜졌을 때만 따로 붙인다.
  root.add(part(spanX, A.lidThickness, length, materials.rackLid, midX, frame.height + A.lidThickness / 2, midZ));

  // 슬롯 empty: GLB 와 같은 이름 규약.
  for (const slot of slots) root.add(node(slot.name, slot));
  return root;
}

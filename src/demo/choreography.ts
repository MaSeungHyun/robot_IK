import { ROLLER_DECK } from "@/constants/cycle";
import { PALLET_MODEL } from "@/constants/modelPoints.generated";

/**
 * 자동차 도어 조립 + AS/RS 연출 데모의 시간표 (순수 함수, three 의존 없음).
 * 시뮬레이션이 아니라 CYCLE 초짜리 한 사이클을 반복 재생하는 연출이다: 모든 물체의 위치는 사이클 안의 시각 t 의 함수다.
 *
 * 흐름: 입고 AMR1 이 팔레트 2개를 입고 컨베이어에 밀어 넣고 돌아가 → 크레인이 2개를 차례로 랙에 적치하며 다른 칸의 팔레트 2개를 꺼내
 * 출고 컨베이어에 내리고 → 중간 AMR2 가 팔레트 2개(왼쪽 도어 2짝 / 오른쪽 도어 2짝)를 한 번에 받아 서쪽 → 동쪽 로봇 옆에 서면
 * 로봇이 도어를 집어 가고 → 빈 팔레트 2개를 비움 자리에 놓고 복귀. 차량 컨베이어는 스톱앤고: 스테이션 1 에서 도어 장착(로봇 4대),
 * 스테이션 2 에서 힌지 볼트 체결(로봇 2대). 차는 완성차가 아니라 차 바닥 프레임이다 (도어는 ioniq.glb 에서 떼어낸 것).
 */
export const CYCLE = 100;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number) => x * x * (3 - 2 * x);
export const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];

/** 키프레임: t 시각의 값 배열. 구간마다 smoothstep(`ease`) 또는 선형 보간. */
export type Key = { t: number; v: readonly number[] };
export function sampleKeys(keys: readonly Key[], t: number, ease = true): number[] {
  if (t <= keys[0].t) return [...keys[0].v];
  const last = keys[keys.length - 1];
  if (t >= last.t) return [...last.v];
  let i = 1;
  while (keys[i].t < t) i++;
  const a = keys[i - 1], b = keys[i];
  const k = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
  const e = ease ? smooth(k) : k;
  return a.v.map((value, index) => lerp(value, b.v[index], e));
}

// ---------------------------------------------------------------- 배치
export const PALLET = { halfDepth: (PALLET_MODEL.max[2] - PALLET_MODEL.min[2]) / 2, halfWidth: (PALLET_MODEL.max[0] - PALLET_MODEL.min[0]) / 2, height: PALLET_MODEL.max[1] - PALLET_MODEL.min[1] };
/** 롤러/컨베이어 윗면 = 팔레트 밑면 높이 (AMR 롤러탑과 같은 높이). */
export const BELT_Y = ROLLER_DECK;
const BELT_LENGTH = 11.7079;
/** AMR 위 팔레트 2개를 AMR 길이 방향(로컬 Z)으로 나란히 싣는 간격 (팔레트 중심 사이). 앞쪽(+) 슬롯 = 첫 팔레트(A). */
export const DECK_PITCH = 1.4;
export const DECK_LENGTH = DECK_PITCH + 2 * PALLET.halfDepth + 0.1;
/** 같은 컨베이어 위에서 팔레트 2개가 줄 서는 간격. */
const QUEUE_GAP = 1.4;

export const CRANE = { x: 0, z: 0, railHalf: 8, fork: 1.4, pdX: 1.25, carriageRest: 0.15, forkOffset: 0.05, mastTop: 9.0, delta: 0.08 } as const;
/** 랙: 통로(Z) 양옆 2줄씩, 한 줄 = 4 bay x 7단 (Rack.glb 데모). yaw π 는 반대편(+X 쪽) 랙. */
export const RACKS = [
  { x: -1.4, z: -3.5, yaw: 0 }, { x: -1.4, z: 3.5, yaw: 0 }, { x: 1.4, z: -3.5, yaw: Math.PI }, { x: 1.4, z: 3.5, yaw: Math.PI },
] as const;
export const RACK_GRID = { bays: 4, levels: 7, bayPitch: 1.7, levelPitch: 1.4, firstY: 0.35 } as const;
const SLOT_COUNT = RACKS.length * RACK_GRID.bays * RACK_GRID.levels;

/** 입고 컨베이어(크레인 P&D 입고 쪽, 흐름 +Z)와 출고 컨베이어 (롤러 윗면 높이). */
const inEnd = -CRANE.railHalf + PALLET.halfDepth, outStart = CRANE.railHalf - PALLET.halfDepth;
export const CONVEYORS = {
  in: { x: CRANE.pdX, start: inEnd - BELT_LENGTH, end: inEnd, speed: 1.5 },
  out: { x: CRANE.pdX, start: outStart, end: outStart + BELT_LENGTH, speed: 1.5 },
} as const;
const inRest = [-CRANE.railHalf, -CRANE.railHalf - QUEUE_GAP] as const; // 팔레트 중심이 멈추는 곳 (0 = 크레인 P&D 입고)
const outRest = [CONVEYORS.out.end - PALLET.halfDepth, CONVEYORS.out.end - PALLET.halfDepth - QUEUE_GAP] as const;
const inStart = CONVEYORS.in.start + PALLET.halfDepth;
const outStartZ = CRANE.railHalf;

/** 차량 컨베이어 (X = 16, 흐름 +Z). 스테이션 z: 0 = 대기, 1 = 도어 장착, 2 = 볼트 체결, 3 = 완성 대기. */
export const CAR_LINE = { x: 16, pitch: 10, z0: 4, from: -8, to: 42, elevation: 0.3, advanceFrom: CYCLE - 8, advanceTo: CYCLE - 1 } as const;
export const stationZ = (slot: number) => CAR_LINE.z0 + CAR_LINE.pitch * slot;

/**
 * 도어 4짝 (ioniq.glb 에서 떼어낸 IoniqDoor_*.glb, scripts/extract-ioniq-doors.mjs 출력).
 * top = 차 로컬(바닥 중심, 앞 = +Z, 오른쪽 = +X) 장착 위치 = 도어 GLB 원점(윗변 중심), height/length = 도어 크기.
 */
export type DoorKey = "FL" | "FR" | "RL" | "RR";
export const DOORS: Record<DoorKey, { side: -1 | 1; front: boolean; top: Vec3; height: number; length: number }> = {
  FL: { side: -1, front: true, top: [-0.859, 1.065, 0.322], height: 0.712, length: 1.179 },
  FR: { side: 1, front: true, top: [0.866, 1.065, 0.322], height: 0.712, length: 1.179 },
  RL: { side: -1, front: false, top: [-0.854, 1.102, -0.858], height: 0.681, length: 1.238 },
  RR: { side: 1, front: false, top: [0.861, 1.102, -0.858], height: 0.681, length: 1.238 },
};
/** 힌지 볼트 (차 로컬): 앞문 힌지(z≈0.87)와 뒷문 힌지(z≈-0.28)에 각 2개, x = 도어 바깥면. 순서: [앞 위, 앞 아래, 뒤 위, 뒤 아래]. */
export const BOLT_X = 0.962;
export const BOLTS: readonly Vec3[] = [[BOLT_X, 0.95, 0.87], [BOLT_X, 0.55, 0.87], [BOLT_X, 0.95, -0.28], [BOLT_X, 0.58, -0.28]];
/** 팔레트 위 도어 자리 (팔레트 로컬 z): 0 = 뒷문, 1 = 앞문. 도어는 팔레트 X 방향으로 길게 세워 둔다. */
export const DOOR_PALLET_Z = [-0.3, 0.3] as const;
export const DOOR_ON_PALLET_Y = PALLET.height;

export const DOCK_AMR1: Vec2 = [-6, -22];
export const EMPTY_STAND = { x: 24.5, z: [6.3, 7.7] as const, length: 2.9 };

// ---------------------------------------------------------------- AMR 경로 (v = [x, z, yaw])
export type AmrKey = Key & { v: readonly [number, number, number] };
function drive(keys: AmrKey[], points: readonly (readonly [number, number, number?])[], speed: number) {
  for (const point of points) {
    const last = keys[keys.length - 1];
    const dist = Math.hypot(point[0] - last.v[0], point[1] - last.v[1]);
    keys.push({ t: last.t + Math.max(dist / speed, 0.8), v: [point[0], point[1], point[2] ?? last.v[2]] });
  }
}
const wait = (keys: AmrKey[], until: number) => { const last = keys[keys.length - 1]; keys.push({ t: until, v: last.v }); };

// AMR1: 팔레트 2개를 싣고 입고 컨베이어 시작에 서서 앞쪽(+Z) 팔레트부터 차례로 롤오프
const AMR1_STOP: readonly [number, number] = [CONVEYORS.in.x, CONVEYORS.in.start - 1.1 - DECK_PITCH / 2];
const AMR1_SPAWN = 1.5;
export const AMR1_ROLL = [{ from: 5.5, to: 8.5 }, { from: 7.5, to: 10.5 }] as const;
export const AMR1_KEYS: AmrKey[] = (() => {
  const keys: AmrKey[] = [{ t: 0, v: [DOCK_AMR1[0], DOCK_AMR1[1], 0] }];
  wait(keys, AMR1_SPAWN);
  drive(keys, [[AMR1_STOP[0], DOCK_AMR1[1]], AMR1_STOP], 2.2);
  wait(keys, AMR1_ROLL[1].to + 0.5);
  drive(keys, [[AMR1_STOP[0], DOCK_AMR1[1]], [DOCK_AMR1[0], DOCK_AMR1[1]]], 2.2);
  wait(keys, CYCLE);
  return keys;
})();

// AMR2: 출고 컨베이어 끝에서 팔레트 2개를 받고 → 서쪽 정차 → 동쪽 정차 → 빈 팔레트 비움 → 복귀
const AMR2_STOP: readonly [number, number] = [CONVEYORS.out.x, CONVEYORS.out.end + 0.9 + DECK_PITCH / 2];
export const AMR2_WEST: Vec2 = [11.4, 14], AMR2_EAST: Vec2 = [20.6, 14];
const AMR2_DROP: Vec2 = [EMPTY_STAND.x, EMPTY_STAND.z[1] + 0.9 + DECK_PITCH / 2 + 0.7];
export const AMR2_LOAD = [{ from: 3, to: 6.5 }, { from: 6, to: 9.5 }] as const;
const HALF_TURN = Math.PI / 2;
/** 로봇이 팔레트에서 도어를 들어올린 뒤 AMR 이 떠나기까지 (로봇 시작 시각 기준 초). */
const DOOR_PICK_LEAVE = 8;
/** 정차 도착/출발 시각은 경로에서 계산한다 (로봇 시작 시각의 기준). */
export const AMR2_TIMES = { westArrive: 0, westLeave: 0, eastArrive: 0, eastLeave: 0, dropFrom: 0, dropTo: 0 };
export const AMR2_KEYS: AmrKey[] = (() => {
  const keys: AmrKey[] = [{ t: 0, v: [AMR2_STOP[0], AMR2_STOP[1], 0] }];
  wait(keys, AMR2_LOAD[1].to + 0.5);
  drive(keys, [[AMR2_WEST[0], AMR2_STOP[1], HALF_TURN], AMR2_WEST], 2.2);
  AMR2_TIMES.westArrive = keys[keys.length - 1].t;
  wait(keys, AMR2_TIMES.westArrive + 0.5 + DOOR_PICK_LEAVE);
  AMR2_TIMES.westLeave = keys[keys.length - 1].t;
  drive(keys, [[AMR2_WEST[0], 19], [AMR2_EAST[0], 19], AMR2_EAST], 2.2);
  AMR2_TIMES.eastArrive = keys[keys.length - 1].t;
  wait(keys, AMR2_TIMES.eastArrive + 0.5 + DOOR_PICK_LEAVE);
  AMR2_TIMES.eastLeave = keys[keys.length - 1].t;
  drive(keys, [[AMR2_DROP[0], AMR2_EAST[1], 0], AMR2_DROP], 2.2);
  AMR2_TIMES.dropFrom = keys[keys.length - 1].t;
  wait(keys, AMR2_TIMES.dropFrom + 5.5);
  AMR2_TIMES.dropTo = keys[keys.length - 1].t;
  drive(keys, [[AMR2_DROP[0], AMR2_STOP[1]], AMR2_STOP], 2.6);
  wait(keys, CYCLE);
  return keys;
})();

// ---------------------------------------------------------------- 슬롯 점유와 크레인 계획
export type Slot = { rack: number; bay: number; level: number };
const slotOf = (id: number): Slot => ({ rack: Math.floor(id / (RACK_GRID.bays * RACK_GRID.levels)), bay: Math.floor(id / RACK_GRID.levels) % RACK_GRID.bays, level: id % RACK_GRID.levels });
/** 슬롯의 팔레트 밑면 중심 (월드)과 크레인 포크가 뻗는 방향(-1 = -X). */
export function slotPose(id: number) {
  const s = slotOf(id), rack = RACKS[s.rack];
  const local = (s.bay - (RACK_GRID.bays - 1) / 2) * RACK_GRID.bayPitch;
  return { x: rack.x, y: RACK_GRID.firstY + s.level * RACK_GRID.levelPitch, z: rack.z + (rack.yaw === 0 ? local : -local), side: rack.x < 0 ? -1 : 1, yaw: rack.yaw };
}
const hash = (i: number) => ((Math.imul(i + 1, 2654435761) >>> 0) % 1000);
const byHash = Array.from({ length: SLOT_COUNT }, (_, i) => i).sort((a, b) => hash(a) - hash(b));

type Occupancy = { cycle: number; occupied: Set<number>; queue: number[]; slotsIn: [number, number]; slotsOut: [number, number] };
let cache: Occupancy | null = null;
/** 사이클 n 시작 시점의 랙 점유와 이번 사이클의 적치/반출 슬롯 각 2개. 2개 넣고 2개 빼서 점유 수는 일정하다. */
export function occupancyAt(cycle: number): Occupancy {
  if (!cache || cache.cycle > cycle) {
    const queue = byHash.filter((id) => hash(id) % 100 < 52);
    cache = { cycle: 0, occupied: new Set(queue), queue, slotsIn: [-1, -1], slotsOut: [-1, -1] };
    pick(cache);
  }
  while (cache.cycle < cycle) {
    for (const id of cache.slotsOut) { cache.occupied.delete(id); cache.queue.shift(); }
    for (const id of cache.slotsIn) { cache.occupied.add(id); cache.queue.push(id); }
    cache.cycle++;
    pick(cache);
  }
  return cache;
}
function pick(state: Occupancy) {
  state.slotsOut = [state.queue[0], state.queue[1]];
  // 통로 양쪽 랙을 번갈아 쓰고, 한 사이클의 두 팔레트는 서로 다른 줄(왼쪽/오른쪽)에 넣는다.
  const free = (rackParity: number, taken?: number) => byHash.find((id) => !state.occupied.has(id) && id !== taken && slotOf(id).rack % 2 === rackParity) ?? byHash.find((id) => !state.occupied.has(id) && id !== taken) ?? 0;
  const first = free(state.cycle % 2);
  state.slotsIn = [first, free((state.cycle + 1) % 2, first)];
}

export type CraneAxes = { travel: number; lift: number; fork: number };
/** 팔레트 i (0 = A, 1 = B) 의 크레인 일정: 입고 컨베이어에서 집기 → 랙 적치 → 다른 칸에서 반출 → 출고 컨베이어에 내리기. */
export type CranePlan = { keys: Key[]; slotsIn: [number, number]; slotsOut: [number, number]; pickIn: number[]; placeIn: number[]; pickOut: number[]; placeOut: number[]; end: number };
const liftFor = (bottomY: number) => Math.max(0, bottomY - CRANE.forkOffset - CRANE.carriageRest);
const V = { travel: 4.5, lift: 1.6, fork: 1.2 };
export const CRANE_START = 18;
const planCache = new Map<number, CranePlan>();
export function cranePlan(cycle: number): CranePlan {
  const cached = planCache.get(cycle);
  if (cached) return cached;
  const { slotsIn, slotsOut } = occupancyAt(cycle);
  const d = CRANE.delta;
  const home = [0, liftFor(BELT_Y - d), 0];
  const keys: Key[] = [{ t: 0, v: home }, { t: CRANE_START, v: home }];
  const move = (to: Partial<CraneAxes>) => {
    const from = keys[keys.length - 1];
    const next = [to.travel ?? from.v[0], to.lift ?? from.v[1], to.fork ?? from.v[2]];
    const dur = Math.max(Math.abs(next[0] - from.v[0]) / V.travel, Math.abs(next[1] - from.v[1]) / V.lift, Math.abs(next[2] - from.v[2]) / V.fork) + 0.5;
    keys.push({ t: from.t + dur, v: next });
    return from.t + dur;
  };
  const zOf = (z: number) => z + CRANE.railHalf;
  const plan: CranePlan = { keys, slotsIn, slotsOut, pickIn: [], placeIn: [], pickOut: [], placeOut: [], end: 0 };
  for (let i = 0; i < 2; i++) {
    move({ travel: 0, lift: liftFor(BELT_Y - d), fork: CRANE.pdX });
    plan.pickIn.push(move({ lift: liftFor(BELT_Y + d) }));
    move({ fork: 0 });
    const s = slotPose(slotsIn[i]);
    move({ travel: zOf(s.z), lift: liftFor(s.y + d) });
    move({ fork: s.side * CRANE.fork });
    plan.placeIn.push(move({ lift: liftFor(s.y - d) }));
    move({ fork: 0 });
    const r = slotPose(slotsOut[i]);
    move({ travel: zOf(r.z), lift: liftFor(r.y - d) });
    move({ fork: r.side * CRANE.fork });
    plan.pickOut.push(move({ lift: liftFor(r.y + d) }));
    move({ fork: 0 });
    move({ travel: zOf(CRANE.railHalf), lift: liftFor(BELT_Y + d) });
    move({ fork: CRANE.pdX });
    plan.placeOut.push(move({ lift: liftFor(BELT_Y - d) }));
    move({ fork: 0 });
  }
  move({ travel: 0, lift: liftFor(BELT_Y - d) });
  plan.end = keys[keys.length - 1].t;
  keys.push({ t: Math.max(CYCLE, plan.end + 0.01), v: keys[keys.length - 1].v });
  if (planCache.size > 64) planCache.clear();
  planCache.set(cycle, plan);
  return plan;
}
export const craneAxesAt = (plan: CranePlan, t: number): CraneAxes => { const [travel, lift, fork] = sampleKeys(plan.keys, t); return { travel, lift, fork }; };
/** 포크 위 팔레트 밑면 중심 (월드). */
export const cranePayload = (a: CraneAxes) => ({ x: CRANE.x + a.fork, y: a.lift + CRANE.carriageRest + CRANE.forkOffset, z: CRANE.z - CRANE.railHalf + a.travel });

// ---------------------------------------------------------------- 팔레트 상태
export type PalletPose = { visible: boolean; x: number; y: number; z: number; yaw: number; scale?: number };
const hidden: PalletPose = { visible: false, x: 0, y: 0, z: 0, yaw: 0 };
const at = (x: number, y: number, z: number, yaw = 0, scale = 1): PalletPose => ({ visible: true, x, y, z, yaw, scale });
const amr1 = (t: number) => sampleKeys(AMR1_KEYS, t, false);
const amr2 = (t: number) => sampleKeys(AMR2_KEYS, t, false);
export const amr1Pose = (t: number): readonly [number, number, number] => { const [x, z, yaw] = amr1(t); return [x, z, yaw]; };
export const amr2Pose = (t: number): readonly [number, number, number] => { const [x, z, yaw] = amr2(t); return [x, z, yaw]; };
/** AMR 위 슬롯 (sign +1 = 앞쪽 슬롯 = 첫 팔레트 A, -1 = 뒤쪽 슬롯 B)의 팔레트 중심. */
export const deckSlot = (pose: readonly [number, number, number], sign: 1 | -1): readonly [number, number] => [pose[0] + Math.sin(pose[2]) * DECK_PITCH / 2 * sign, pose[1] + Math.cos(pose[2]) * DECK_PITCH / 2 * sign];
const beltSpeedIn = CONVEYORS.in.speed;
/** 입고 팔레트 i 가 컨베이어에서 정지 위치에 도착하는 시각. */
const inArrive = (i: number) => AMR1_ROLL[i].to + (inRest[i] - inStart) / beltSpeedIn;
export const inboundReadyAt = [inArrive(0), inArrive(1)] as const;

/** 이번 사이클에 입고되는 팔레트 i (AMR1 → 입고 컨베이어 → 크레인 → 랙). */
export function palletIn(i: 0 | 1, t: number, plan: CranePlan): PalletPose {
  if (t >= plan.placeIn[i]) { const s = slotPose(plan.slotsIn[i]); return at(s.x, s.y, s.z); }
  if (t >= plan.pickIn[i]) { const a = cranePayload(craneAxesAt(plan, t)); return at(a.x, a.y, a.z); }
  const roll = AMR1_ROLL[i];
  if (t >= roll.to) {
    // 두 번째 팔레트는 첫 팔레트가 크레인에 집힌 뒤 P&D 위치로 한 칸 전진한다.
    const rest = i === 1 ? lerp(inRest[1], inRest[0], smooth(seg(t, plan.pickIn[0], plan.pickIn[0] + 1.2))) : inRest[i];
    return at(CONVEYORS.in.x, BELT_Y, Math.min(rest, inStart + (t - roll.to) * beltSpeedIn));
  }
  const a = amr1(t), slot = deckSlot([a[0], a[1], a[2]], i === 0 ? 1 : -1);
  if (t >= roll.from) return at(slot[0] + (CONVEYORS.in.x - slot[0]) * seg(t, roll.from, roll.to), BELT_Y, lerp(slot[1], inStart, seg(t, roll.from, roll.to)));
  return at(slot[0], BELT_Y, slot[1], 0, smooth(seg(t, 0, AMR1_SPAWN)));
}
/** 이번 사이클에 랙에서 꺼내 출고 컨베이어에 내려놓는 팔레트 i (다음 사이클 시작에 AMR2 가 받는다). */
export function palletOutProducer(i: 0 | 1, t: number, plan: CranePlan): PalletPose {
  if (t < plan.pickOut[i]) return hidden;
  if (t < plan.placeOut[i]) { const a = cranePayload(craneAxesAt(plan, t)); return at(a.x, a.y, a.z); }
  return at(CONVEYORS.out.x, BELT_Y, Math.min(outRest[i], outStartZ + (t - plan.placeOut[i]) * CONVEYORS.out.speed));
}
/** 지난 사이클에 꺼낸 팔레트 i: 출고 컨베이어 끝 → AMR2 (A = 앞 슬롯, B = 뒤 슬롯) → 로봇 옆 → 빈 팔레트 비움 자리. */
export function palletOutConsumer(i: 0 | 1, t: number): PalletPose {
  const load = AMR2_LOAD[i], sign = i === 0 ? 1 : -1;
  if (t < load.from) return at(CONVEYORS.out.x, BELT_Y, outRest[i]);
  const a = amr2(t), pose: readonly [number, number, number] = [a[0], a[1], a[2]], slot = deckSlot(pose, sign);
  if (t < load.to) { const k = seg(t, load.from, load.to); return at(lerp(CONVEYORS.out.x, slot[0], k), BELT_Y, lerp(outRest[i], slot[1], k), pose[2]); }
  // 비움 자리: 앞 슬롯 B(뒤쪽, 스탠드에 가까운 쪽)부터 -Z 로 굴려 내린다. 스탠드 슬롯 0 = 먼 쪽(A), 1 = 가까운 쪽(B)... z[0] < z[1] 이므로 B -> z[0].
  const stand = EMPTY_STAND.z[i === 1 ? 0 : 1];
  const drop = i === 1 ? [AMR2_TIMES.dropFrom, AMR2_TIMES.dropFrom + 2.5] : [AMR2_TIMES.dropFrom + 2.5, AMR2_TIMES.dropTo];
  if (t < drop[0]) return at(slot[0], BELT_Y, slot[1], pose[2]);
  if (t < drop[1]) return at(EMPTY_STAND.x, BELT_Y, lerp(slot[1], stand, seg(t, drop[0], drop[1])), 0);
  return at(EMPTY_STAND.x, BELT_Y, stand, 0);
}
export function craneSlotHidden(t: number, plan: CranePlan, slot: number) { const i = (plan.slotsOut as number[]).indexOf(slot); return i >= 0 && t >= plan.pickOut[i]; }
export const slotCount = SLOT_COUNT;

// ---------------------------------------------------------------- 차량 컨베이어와 로봇 일정
export const carAdvance = (t: number) => smooth(seg(t, CAR_LINE.advanceFrom, CAR_LINE.advanceTo));
/** 슬롯 s (-1..3) 의 차체 z. */
export const carZ = (slot: number, t: number) => stationZ(slot) + CAR_LINE.pitch * carAdvance(t);

export type RobotRole = "door" | "bolt";
export type RobotSpec = {
  id: string; role: RobotRole; x: number; z: number; side: -1 | 1; start: number;
  /** 도어 로봇: 장착할 도어, 그 도어가 실린 팔레트(0 = A 왼쪽 / 1 = B 오른쪽)와 팔레트 위 자리(0 뒷문, 1 앞문). */
  door?: DoorKey; pallet?: 0 | 1; slotOnPallet?: 0 | 1;
};
/** 로봇은 차를 둘러싸고 대각선으로 서서 팔을 사선으로 뻗어 도어를 돌려 붙인다 (앞문 로봇은 앞쪽, 뒷문 로봇은 뒤쪽으로 비껴 서 있다). */
const WEST_START = AMR2_TIMES.westArrive + 0.5, EAST_START = AMR2_TIMES.eastArrive + 0.5;
export const ROBOTS: readonly RobotSpec[] = [
  { id: "door-w-rear", role: "door", x: 13.2, z: 12.0, side: -1, door: "RL", pallet: 0, slotOnPallet: 0, start: WEST_START },
  { id: "door-w-front", role: "door", x: 13.2, z: 16.0, side: -1, door: "FL", pallet: 0, slotOnPallet: 1, start: WEST_START },
  { id: "door-e-rear", role: "door", x: 18.8, z: 12.0, side: 1, door: "RR", pallet: 1, slotOnPallet: 0, start: EAST_START },
  { id: "door-e-front", role: "door", x: 18.8, z: 16.0, side: 1, door: "FR", pallet: 1, slotOnPallet: 1, start: EAST_START },
  { id: "bolt-w", role: "bolt", x: 13.3, z: 22.4, side: -1, start: 20 },
  { id: "bolt-e", role: "bolt", x: 18.7, z: 22.4, side: 1, start: 20 },
];
/** 로봇 베이스가 차(스테이션 중심)를 향하는 yaw (모델 정면 = 로컬 -Z). */
export const robotYaw = (spec: RobotSpec) => { const target = spec.role === "door" ? stationZ(1) : stationZ(2); return Math.atan2(-(CAR_LINE.x - spec.x), -(target - spec.z)); };

/** 도어 로봇 시각 (시작 기준 초): 집기 위 → 집기 → 집기 유지(attach) → 들어올림 → 돌려 올리는 중간점 → 장착 위 → 장착 → 유지(release) → 후퇴 → 복귀. */
export const DOOR_STEPS = { abovePick: 3, pick: 4.5, attach: 5.2, lift: 6.8, swing: 10, aboveMount: 13, mount: 15, release: 18, retreat: 20.5, home: 24 } as const;
export const doorTimes = (spec: RobotSpec) => ({ attach: spec.start + DOOR_STEPS.attach, release: spec.start + DOOR_STEPS.release, liftEnd: spec.start + DOOR_STEPS.lift, swingEnd: spec.start + DOOR_STEPS.aboveMount });
/** 볼트 로봇: 볼트 b 의 조임 구간 (접근 → 접촉 → 조임 → 후퇴), 5초 간격. */
export const BOLT_STEP = 5;
/** 로봇은 받침대(높이 m) 위에 서서 도어 윗변(높은 팔레트 위)까지 닿는다. */
export const ROBOT_ELEVATION = 0.5;
export const boltTimes = (spec: RobotSpec, bolt: number) => { const s = spec.start + bolt * BOLT_STEP; return { approach: s, contact: s + 2, tightenFrom: s + 2.5, tightenTo: s + 4, retract: s + 5 }; };

const worldOnCar = (slot: number, local: Vec3, side = 1): Vec3 => [CAR_LINE.x + local[0] * side, CAR_LINE.elevation + local[1], stationZ(slot) + local[2]];
/** 도어 윗변 중심 (월드): 팔레트 위(집는 점)와 차에 장착된 위치. */
export function doorPickPoint(spec: RobotSpec): Vec3 {
  const stop = spec.side < 0 ? AMR2_WEST : AMR2_EAST, pose: readonly [number, number, number] = [stop[0], stop[1], HALF_TURN];
  const slot = deckSlot(pose, spec.pallet === 0 ? 1 : -1), dz = DOOR_PALLET_Z[spec.slotOnPallet ?? 0], door = DOORS[spec.door as DoorKey];
  return [slot[0] + Math.sin(HALF_TURN) * dz, BELT_Y + DOOR_ON_PALLET_Y + door.height, slot[1] + Math.cos(HALF_TURN) * dz];
}
export const doorMountPoint = (spec: RobotSpec, slot = 1): Vec3 => worldOnCar(slot, DOORS[spec.door as DoorKey].top);
/** 볼트 월드 위치(차 로컬 x 는 오른쪽 기준이라 side 로 뒤집는다). */
export const boltPoint = (spec: RobotSpec, bolt: number, slot = 2): Vec3 => worldOnCar(slot, BOLTS[bolt], spec.side);

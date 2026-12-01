import { CRANE_DEFAULTS } from "@/constants/crane";
import type { EquipmentSettings } from "@/types/layout";

/**
 * 스태커 크레인의 기구학 기준 데이터 (three 의존 없는 순수 데이터: 헤드리스 시뮬·워커에서도 쓴다).
 * 값은 StackerCrane.glb 의 이름 있는 empty (domain/crane/rigNames.ts) 에서 읽거나, 없으면 플레이스홀더 계산값이다.
 * 좌표는 모두 크레인 루트 프레임, 모델 저장 자세(포크 수축 · 캐리지 최저) 기준, 단위 m.
 */
export type Vec3 = { x: number; y: number; z: number };

/** 값의 출처: GLB 노드 / 플레이스홀더 모델의 노드 / 노드가 없어 계산한 기본값. */
export type RigSource = "glb" | "placeholder" | "default";

export type CraneRig = {
  /** 주행 범위: Crane_Travel 피벗이 갈 수 있는 양 끝 (z 만 의미, y = 레일 상면). */
  railStart: Vec3;
  railEnd: Vec3;
  /** 저장 자세에서 Crane_Travel 피벗 위치. */
  travelRest: Vec3;
  /** 저장 자세(최저)에서 Crane_Carriage 피벗 위치와, 캐리지 피벗이 올라갈 수 있는 상한 위치. */
  carriageRest: Vec3;
  mastTop: Vec3;
  /** 포크 수축 시 팔레트 밑면 중심, 그리고 +X / −X 최대 돌출 거리(m, 양수). */
  forkPoint: Vec3;
  forkStroke: number;
  forkStrokeNeg: number;
  /** 입고/출고 P&D 팔레트 밑면 중심 (x 부호 = 포크가 뻗는 쪽). 모델에 없고 기본값도 못 쓰면 null. */
  pdIn: Vec3 | null;
  pdOut: Vec3 | null;
  /** 실제 노드 이름 (녹화의 partName). 없으면 null = 그 축은 움직이지 못한다. */
  parts: { travel: string | null; carriage: string | null; fork: string | null; forkMid: string[] };
  /** 항목별 출처 (경고·디버그 표시용). */
  sources: Record<string, RigSource>;
};

/** 크레인 3축 값: travel = railStart 에서 레일 방향 거리(0..range), lift = 저장 자세에서 위로(0..range), fork = X 변위(부호 = 방향). */
export type CraneAxes = { travel: number; lift: number; fork: number };

/** 주행/승강 가능 길이. */
export const craneTravelRange = (rig: CraneRig) => Math.abs(rig.railEnd.z - rig.railStart.z);
export const craneLiftRange = (rig: CraneRig) => Math.max(0, rig.mastTop.y - rig.carriageRest.y);

/** 저장 자세의 축 값 (포크 수축, 캐리지 최저, 주행은 Crane_Travel 가 저장된 위치). */
export function craneRestAxes(rig: CraneRig): CraneAxes {
  return { travel: rig.travelRest.z - Math.min(rig.railStart.z, rig.railEnd.z), lift: 0, fork: 0 };
}

const clamp = (value: number, [min, max]: readonly number[]) => Math.min(max, Math.max(min, value));
const finite = (value: number | undefined) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/** 설정 패널 값 + 기본값: 모션 파라미터 (허용 범위로 자른다). */
export function craneParams(settings: EquipmentSettings | undefined) {
  const L = CRANE_DEFAULTS.limits;
  const speed = (v: number | undefined, d: number) => clamp(finite(v) ?? d, L.speed);
  const accel = (v: number | undefined, d: number) => clamp(finite(v) ?? d, L.accel);
  return {
    travelSpeed: speed(settings?.craneTravelSpeed, CRANE_DEFAULTS.travelSpeed),
    travelAccel: accel(settings?.craneTravelAccel, CRANE_DEFAULTS.travelAccel),
    liftSpeed: speed(settings?.craneLiftSpeed, CRANE_DEFAULTS.liftSpeed),
    liftAccel: accel(settings?.craneLiftAccel, CRANE_DEFAULTS.liftAccel),
    forkSpeed: speed(settings?.craneForkSpeed, CRANE_DEFAULTS.forkSpeed),
    forkAccel: accel(settings?.craneForkAccel, CRANE_DEFAULTS.forkAccel),
    dwellSeconds: clamp(finite(settings?.craneDwellSeconds) ?? CRANE_DEFAULTS.dwellSeconds, CRANE_DEFAULTS.limits.dwell),
    cycleMode: settings?.craneCycleMode ?? CRANE_DEFAULTS.cycleMode,
    rackLines: settings?.craneRackLines ?? CRANE_DEFAULTS.rackLines,
  };
}

/** rig 기본값에 영향을 주는 설정만 (모델 노드가 없을 때의 레일 길이·마스트 높이). */
export type CraneRigSettings = Pick<EquipmentSettings, "craneRailLength" | "craneMastHeight">;

/** 노드가 없을 때 쓰는 플레이스홀더 기본 rig (설정의 레일 길이·마스트 높이 반영). 모델 저장 자세: 주행은 레일 시작 끝. */
export function defaultCraneRig(settings: CraneRigSettings | undefined): CraneRig {
  const D = CRANE_DEFAULTS;
  const length = clamp(finite(settings?.craneRailLength) ?? D.railLength, D.limits.railLength);
  const mast = clamp(finite(settings?.craneMastHeight) ?? D.mastHeight, D.limits.mastHeight);
  const half = length / 2;
  const at = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
  const deckY = D.carriageRestY;
  const sources: Record<string, RigSource> = {};
  for (const key of ["railStart", "railEnd", "travelRest", "carriageRest", "mastTop", "forkPoint", "forkStroke", "forkStrokeNeg", "pdIn", "pdOut"]) sources[key] = "default";
  return {
    railStart: at(0, 0, -half),
    railEnd: at(0, 0, half),
    travelRest: at(0, 0, -half),
    carriageRest: at(0, deckY, -half),
    mastTop: at(0, mast, -half),
    forkPoint: at(0, deckY + D.forkRestHeight, -half),
    forkStroke: D.forkStroke,
    forkStrokeNeg: D.forkStroke,
    // 입고 P&D 는 레일 시작 끝, 출고 P&D 는 반대 끝 (양끝으로 나눔 — 2026-11-27 결정).
    pdIn: at(D.pdSide, D.pdHeight, -half),
    pdOut: at(D.pdSide, D.pdHeight, half),
    parts: { travel: "Crane_Travel", carriage: "Crane_Carriage", fork: "Crane_Fork", forkMid: [] },
    sources,
  };
}

/** 실제 GLB 에서 읽은 rig (모델이 로드되면 등록). 헤드리스에서는 비어 있어 기본 rig 를 쓴다. */
let glbRig: CraneRig | null = null;
export function registerCraneModelRig(rig: CraneRig | null) {
  glbRig = rig;
}

/** 설정의 레일 길이·마스트 높이를 rig 의 주행 범위·승강 상한에 반영한다. 값이 없으면 기존 rig 치수를 유지한다. */
export function applyCraneDimensions(rig: CraneRig, settings: CraneRigSettings | undefined): CraneRig {
  const D = CRANE_DEFAULTS;
  const length = clamp(finite(settings?.craneRailLength) ?? craneTravelRange(rig), D.limits.railLength);
  const mast = clamp(finite(settings?.craneMastHeight) ?? rig.mastTop.y, D.limits.mastHeight);
  const oldRange = craneTravelRange(rig);
  if (Math.abs(oldRange - length) < 1e-8 && Math.abs(rig.mastTop.y - mast) < 1e-8) return rig;
  const mid = (rig.railStart.z + rig.railEnd.z) / 2;
  const dir = rig.railEnd.z >= rig.railStart.z ? 1 : -1;
  const startZ = mid - dir * (length / 2);
  const endZ = mid + dir * (length / 2);
  const span = rig.railEnd.z - rig.railStart.z;
  const mapZ = (z: number) => (Math.abs(span) < 1e-8 ? startZ : startZ + ((z - rig.railStart.z) / span) * (endZ - startZ));
  const mapPd = (pd: Vec3 | null): Vec3 | null => (pd ? { x: pd.x, y: pd.y, z: mapZ(pd.z) } : null);
  return {
    ...rig,
    railStart: { ...rig.railStart, z: startZ },
    railEnd: { ...rig.railEnd, z: endZ },
    travelRest: { ...rig.travelRest, z: mapZ(rig.travelRest.z) },
    carriageRest: { ...rig.carriageRest, z: mapZ(rig.carriageRest.z) },
    mastTop: { x: rig.mastTop.x, y: mast, z: mapZ(rig.mastTop.z) },
    forkPoint: { ...rig.forkPoint, z: mapZ(rig.forkPoint.z) },
    pdIn: mapPd(rig.pdIn),
    pdOut: mapPd(rig.pdOut),
  };
}

/** 시뮬이 쓰는 크레인 rig: GLB 가 있으면 그것을 바탕으로, 설정의 레일 길이·마스트 높이를 반영한다. */
export function craneRigOf(settings: CraneRigSettings | undefined): CraneRig {
  return applyCraneDimensions(glbRig ?? defaultCraneRig(settings), settings);
}

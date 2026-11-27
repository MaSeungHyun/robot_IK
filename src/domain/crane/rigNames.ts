/**
 * GLB 노드 이름 규약 (모델러 전달용 규약은 docs/stacker-crane-design.md 9.2). 앱(models/*)과 빌드 스크립트가 같은 이름을
 * 쓰도록 이름만 모은 순수 모듈이다 (import 없음).
 */

/** 이름 정리: Blender 중복 접미사(".001") 제거 + 소문자. (GLTFLoader 는 "."을 지우므로 저작 이름은 userData.name 에 있다.) */
export const cleanRigName = (name: string) => name.replace(/\.\d+$/, "").toLowerCase();

/** 비교용 키: 정리한 이름에서 영숫자만. Crane_Fork_point / crane.fork.point / CraneForkPoint 가 같은 키가 된다. */
export const normKey = (name: string) => cleanRigName(name).replace(/[^a-z0-9]/g, "");

/** 스태커 크레인 GLB (StackerCrane.glb) 의 노드 이름. 구동 그룹과 상호작용 지점(empty, 이름이 _point 로 끝남). */
export const CRANE_NODES = {
  /** 구동 그룹 */
  travel: "Crane_Travel",
  carriage: "Crane_Carriage",
  fork: "Crane_Fork",
  /** 포크 중간단 접두사: Crane_Fork_Mid1, Crane_Fork_Mid2 ... (스트로크의 1/2 이동) */
  forkMidPrefix: "Crane_Fork_Mid",
  /** 상호작용 지점 */
  railStart: "Crane_Rail_Start_point",
  railEnd: "Crane_Rail_End_point",
  mastTop: "Crane_Mast_Top_point",
  forkPoint: "Crane_Fork_point",
  forkReach: "Crane_Fork_Reach_point",
  forkReachNeg: "Crane_Fork_Reach_Neg_point",
  pdIn: "Crane_PD_In_point",
  pdOut: "Crane_PD_Out_point",
} as const;

/** 크레인 노드가 하나라도 있는지 판단할 때 쓰는 접두사 키. */
export const CRANE_PREFIX_KEY = normKey("Crane_");

/** AS/RS 랙 GLB (Rack_AS.glb) 의 공용 노드. 슬롯은 parseAsrsSlotName / parseLegacyRackSlotName 으로 읽는다. */
export const ASRS_NODES = {
  face: "Rack_Face_point",
} as const;

/** 크레인 컨베이어 GLB (CraneConveyor.glb) 의 노드. */
export const CONVEYOR_NODES = {
  start: "Conv_Start_point",
  end: "Conv_End_point",
  drop: "Conv_Drop_point",
  pick: "Conv_Pick_point",
  stopper: "Conv_Stopper",
} as const;

/** 로봇 옆 부품 공급 지점 (robot GLB 의 empty, 로봇 로컬 좌표). 설계 문서 6.3. */
export const ROBOT_SUPPLY_NODE = "Robot_Supply_point";

/** AS/RS 슬롯 이름: Rack_B01_L02_point, Rack_B01_L02_D2_point (접두사 자유, 대소문자·.001 무시). bay·단은 1부터. */
export function parseAsrsSlotName(name: string): { bay: number; level: number; deep: number } | null {
  const match = /^(?:.*_)?b(\d+)_l(\d+)(?:_d(\d+))?_point$/.exec(cleanRigName(name));
  return match ? { bay: +match[1], level: +match[2], deep: match[3] ? +match[3] : 1 } : null;
}

/**
 * 기존 Rack.glb 슬롯 이름 (Rack_L_point, Rack_2R_point, 1L_point ...). 열 L/C/R 이 bay 1/2/3 이 된다.
 * level 은 번호가 있을 때만 (없으면 null = 높이순으로 매긴다). scripts/gen-model-points.mjs 와 같은 규칙.
 */
export function parseLegacyRackSlotName(name: string): { level: number | null; column: "L" | "C" | "R" } | null {
  const parts = cleanRigName(name).split("_");
  if (parts.at(-1) !== "point") return null;
  const token = parts.length > 1 ? (parts.at(-2) ?? "") : "";
  const match = /^(\d*)n?([lr]?)$/.exec(token);
  if (!match) return null;
  return { level: match[1] ? +match[1] : null, column: match[2] ? (match[2].toUpperCase() as "L" | "R") : "C" };
}

/** 슬롯 이름 규칙: Rack_B{bay 두 자리}_L{단 두 자리}[_D{깊이}]_point. */
export function asrsSlotName(bay: number, level: number, deep = 1, deepCount = 1) {
  const two = (n: number) => String(n).padStart(2, "0");
  return `Rack_B${two(bay)}_L${two(level)}${deepCount > 1 ? `_D${deep}` : ""}_point`;
}

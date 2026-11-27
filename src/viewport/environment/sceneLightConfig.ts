/** 장면 조명 슬라이더 최솟값. 0이면 장면 조명을 끈다. */
export const SCENE_LIGHT_MIN = 0;

/** 장면 조명 슬라이더 최댓값. */
export const SCENE_LIGHT_MAX = 20;

/** 장면 조명 슬라이더 한 칸 간격. */
export const SCENE_LIGHT_STEP = 1;

/** 장면 조명 기본값. 꺼진 상태라 기존 화면과 같다. */
export const SCENE_LIGHT_DEFAULT = 0;

/**
 * 예전에 체크박스를 켰을 때 쓰던 앰비언트 강도.
 * 저장된 true 값을 이 값으로 옮긴다. Linear sRGB 출력과 AgX 톤매핑에서도 분명히 밝아 보이게 둔 값이다. (이전 2)
 */
export const SCENE_LIGHT_ON_INTENSITY = 8;

/**
 * 장면 조명 반구광 강도.
 * 위에서 부드럽게 채워 앰비언트와 함께 균일한 스튜디오 조명처럼 보이게 한다.
 */
export const SCENE_LIGHT_HEMI_INTENSITY = 1;

/** 반구광 하늘 색. 살짝 차가운 흰색. */
export const SCENE_LIGHT_SKY_COLOR = "#e8f0ff";

/** 반구광 지면 색. 하늘보다 어둡고 낮은 채도의 따뜻한 회색. */
export const SCENE_LIGHT_GROUND_COLOR = "#3d3328";

/** 템플릿 조명이 없고 장면 조명도 꺼져 있을 때 쓰는 기본 앰비언트 강도. 블룸 라이트 목록에도 연결된다. */
export const DEFAULT_AMBIENT_INTENSITY = 2;

/** 슬라이더 값을 허용 범위와 간격에 맞춘다. */
export function clampSceneLight(value: number): number {
  if (!Number.isFinite(value)) return SCENE_LIGHT_DEFAULT;
  const clamped = Math.min(SCENE_LIGHT_MAX, Math.max(SCENE_LIGHT_MIN, value));
  return Math.round(clamped / SCENE_LIGHT_STEP) * SCENE_LIGHT_STEP;
}

/** 저장된 장면 조명 값을 읽는다. 예전 boolean 체크박스는 켜짐→ON 강도, 꺼짐→기본값으로 옮긴다. */
export function sanitizeSceneLight(value: unknown): number {
  if (typeof value === "boolean") return value ? SCENE_LIGHT_ON_INTENSITY : SCENE_LIGHT_DEFAULT;
  if (typeof value === "number") return clampSceneLight(value);
  return SCENE_LIGHT_DEFAULT;
}

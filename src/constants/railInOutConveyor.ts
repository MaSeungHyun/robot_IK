/**
 * 입고/출고 컨베이어 (inbound / outbound / ship). rail_in_out.glb 양 끝단은 원형을 유지하고,
 * 가운데 구간을 반복·슬라이스해 길이를 1 m 단위로 맞춘다. 스태커 크레인 전용 역할은 없다.
 *
 * 모델은 로컬 +Z 가 흐름, 원점은 바닥 위 길이 중심이다. 시작 끝단은 -Z 바깥, 끝 = +Z 바깥.
 * 수치(끝단·피치·다리)는 실측한 rail_in_out.glb 월드 좌표를 따른다.
 */
export const RAIL_IN_OUT_CONVEYOR = {
  /** 길이 스냅 간격 (m). */
  lengthStep: 1,
  /** 새로 놓을 때 쓰는 기본 길이 (m). */
  defaultLength: 12,
  /**
   * 허용하는 최소 길이 (m). 템플릿 11의 2 m 와 같고, 캡 두 개의 합(약 0.78 m)보다 크다.
   */
  minLength: 2,
  /** 허용하는 최대 길이 (m). */
  maxLength: 24,
  /**
   * 컨베이어 바깥 끝의 원본 Z (m). 첫 다리 바깥쪽 발의 바깥 면(실측 최대 5.471214)이다.
   * 그 바깥의 빈 프레임 돌출(최대 5.855728까지 약 38 cm)은 잘라, 양 끝이 다리부터 시작하게 한다.
   */
  sourceEnd: 5.471214294433594,
  /**
   * 끝단 캡의 안쪽 Z 경계 (m). +Z 쪽 첫 다리 쌍(발 중심 5.465 / 5.174, 안쪽 발 최소 5.167)을
   * 온전히 포함한 뒤, 다음 다리 쌍(바깥 발 최대 4.310)과의 긴 간격 안에서 자른다.
   * 다리를 반으로 자르지 않고, 2 × 캡 길이(약 0.78 m)가 2 m 보다 작게 남는다.
   */
  capInner: 5.08,
  /** 중간 지지대 한 칸 피치 (m). 다리 쌍 바깥 발 간격 실측값 1.1630. */
  pitch: 1.163,
  /**
   * 중간 모듈의 원본 Z 중심 (m). 모듈의 +Z 가장자리가 capInner 과 같은 주기 위상
   * (5.08 − 4 × pitch = 0.428)에 오도록 맞춰, 캡과 첫 중간 타일이 같은 간격에서 만난다.
   */
  midCenter: 1.0095,
} as const;

/** 한쪽 끝단 길이 (m) = 바깥 끝과 캡 안쪽 경계. */
export const RAIL_IN_OUT_CAP_LENGTH = RAIL_IN_OUT_CONVEYOR.sourceEnd - RAIL_IN_OUT_CONVEYOR.capInner;

/**
 * 길이를 1 m 단위로 잘라 최소~최대 범위에 넣는다.
 * 예전 0.1 m 스냅 값(예: 11.7)도 가장 가까운 정수 미터로 맞춰 기존 씬을 그대로 불러올 수 있다.
 */
export function snapRailInOutLength(length: number) {
  const { lengthStep: step, minLength, maxLength, defaultLength } = RAIL_IN_OUT_CONVEYOR;
  if (!Number.isFinite(length)) return defaultLength;
  const snapped = Math.round(length / step) * step;
  return Math.min(maxLength, Math.max(minLength, snapped));
}

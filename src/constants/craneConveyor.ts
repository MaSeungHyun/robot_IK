/**
 * 크레인 입·출고 컨베이어 (craneIn / craneOut).
 * TransferConveyor 의 rail_condition.glb 바깥쪽 끝단 프레임과 반복 롤러 구간을 잘라 조립한다.
 * 롤러·프레임을 스케일로 늘리지 않고, 길이는 0.1 m 단위로 맞춘다.
 *
 * 원본 레일은 로컬 +X 로 흐른다. 조립 결과는 다른 컨베이어와 같이 로컬 +Z 흐름, 원점 = 벨트 바닥 중심.
 * 수치(끝단·피치)는 최적화본 rail_condition.glb 정점에서 측정했다.
 */
export const CRANE_CONVEYOR = {
  /** 길이 조절 단위 (m). */
  lengthStep: 0.1,
  /** 새로 놓을 때 기본 길이 (m). 끝단 2개 + 롤러 6칸과 거의 같다. */
  defaultLength: 2.0,
  /** 설정 가능 최소 길이 (m). 양쪽 끝단(약 0.96 m)을 0.1 m 단위로 올린 값. */
  minLength: 1.0,
  /** 설정 가능 최대 길이 (m). */
  maxLength: 12.0,
  /**
   * 원본 메시 로컬 X 바깥 끝 (m). rail_condition 노드 변환 전 값.
   * 안쪽 면은 끝에서 세 번째·네 번째 규칙 롤러 중심의 중점.
   */
  sourceEnd: 6.9861884117126465,
  capInner: 6.50805,
  /** 중간 롤러 한 칸 간격 (m). 규칙 구간의 피치. */
  pitch: 0.17375,
  /** 중간 모듈을 자를 원본 X 중심 (m). 중앙 램프와 끝단에서 떨어진 규칙 롤러. */
  midCenter: 5.9,
} as const;

/** 끝단 프레임 길이 (m) = 바깥 끝 − 안쪽 면. */
export const CRANE_CONVEYOR_CAP_LENGTH = CRANE_CONVEYOR.sourceEnd - CRANE_CONVEYOR.capInner;

/** 길이를 0.1 m 단위로 잘라 허용 범위 안으로 넣는다. */
export function snapCraneConveyorLength(length: number) {
  const { lengthStep: step, minLength, maxLength } = CRANE_CONVEYOR;
  if (!Number.isFinite(length)) return CRANE_CONVEYOR.defaultLength;
  const snapped = Math.round(length / step) * step;
  return Math.min(maxLength, Math.max(minLength, Math.round(snapped * 10) / 10));
}

/**
 * AS/RS 랙 (rackType "asrs") 의 플레이스홀더 격자 기본값. 실제 모델(Rack_AS.glb)에 슬롯 empty (Rack_B01_L01_point ...) 가
 * 있으면 그 좌표가 우선이고, 없거나 일부 없을 때만 이 값으로 계산한 격자를 쓴다 (docs/stacker-crane-design.md 9장).
 * 랙 로컬 프레임은 Rack.glb 와 같다: 원점 = 바닥 중심, bay 는 +Z 로 증가, 단은 +Y 로 증가, 적재면(통로 쪽) = +X.
 * 아래 치수는 모두 임시값(장비 사양 미정)이라 설정/모델 확정 후 조정한다.
 */
export const ASRS_DEFAULTS = {
  /** bay 수 (Z 방향 칸 수). */
  bays: 12,
  /** 단 수 (Y 방향). */
  levels: 6,
  /** 깊이: 1 = 한 칸 깊이, 2 = 2-deep (안쪽 칸이 통로 쪽 칸 뒤에 놓임). */
  depth: 1 as 1 | 2,
  /** bay 간격 (m, 칸 중심 사이). 팔레트 긴 변 1.2 m + 좌우 여유. */
  bayPitch: 1.4,
  /** 한 칸의 깊이 (m, X 방향). 팔레트 + 앞뒤 여유. */
  slotDepth: 1.3,
  /** 단 간격 (m). 팔레트 높이 + 화물 높이 + 빔 + 여유. */
  levelPitch: 1.5,
  /** 1단 선반 높이 (m, 팔레트 밑면 중심의 y). */
  firstLevelY: 0.35,
  /** 설정 입력 허용 범위. */
  limits: { bays: [1, 60], levels: [1, 14] },
  /** 플레이스홀더 프레임 치수 (m): 기둥 한 변, 빔 높이·두께, 랙 앞뒤로 더 나오는 여유. */
  postSize: 0.1,
  beamHeight: 0.12,
  beamDepth: 0.08,
  frameMargin: 0.06,
  /** 플레이스홀더 색. */
  frameColor: "#3b6ea8",
  beamColor: "#e07b24",
} as const;

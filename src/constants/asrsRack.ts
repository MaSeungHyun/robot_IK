/**
 * AS/RS 랙 (rackType "asrs") 의 절차적 격자·프레임 기본값.
 * bay·단·깊이는 장비 설정(asrsBays / asrsLevels / asrsDepth)이 항상 우선한다.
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
  /** 상단 뚜껑 두께 (m). */
  lidThickness: 0.05,
  /** 칸 바닥(선반) 두께와, 슬롯 적재 높이(slot.y, 팔레트 밑면) 아래로 띄우는 간격 (z-fighting 방지). */
  deckThickness: 0.025,
  deckClearance: 0.003,
  deckInset: 0.04,
  /** 끝면(±Z)에 붙는 세로형 라인 표시 간판. 너비는 끝면 전체(랙 깊이), 상단은 뚜껑보다 signTopGap 만큼 아래. 높이는 너비보다 길게 잡는다. */
  signWidth: 0.62,
  signHeight: 1.2,
  signTopGap: 0.22,
  signThickness: 0.03,
  signOffset: 0.003,
  /** 은색 금속 (스테인리스/아연도금): 높은 metalness, 낮은~중간 roughness. */
  frameColor: "#d2d7dc",
  beamColor: "#c5cbd1",
  lidColor: "#dce1e6",
  deckColor: "#9aa3ab",
  signColor: "#1f3a5f",
  signTextColor: "#f4f6f8",
  signMetalness: 0.48,
  signRoughness: 0.28,
  metalness: 0.88,
  roughness: 0.28,
  beamMetalness: 0.86,
  beamRoughness: 0.34,
  lidMetalness: 0.9,
  lidRoughness: 0.24,
  deckMetalness: 0.82,
  deckRoughness: 0.42,
} as const;

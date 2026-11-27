/**
 * 스태커 크레인 (kind "crane") 기본값과 플레이스홀더 치수. 실제 모델(StackerCrane.glb)의 이름 있는 empty 에서 읽은 값이
 * 있으면 그것이 우선이고, 없는 노드만 여기서 계산한 값으로 대체한다 (docs/stacker-crane-design.md 9장).
 * 크레인 로컬 프레임: 원점 = 통로 중심선(x=0) · 레일 중간(z=0) · 바닥(y=0). 주행 = +Z, 승강 = +Y, 포크 = ±X.
 * 속도·가속·치수는 모두 임시값(장비 사양 미정)이다. 설정 패널에서 바꿀 수 있고, 사양이 확정되면 이 값만 교체한다.
 */
export const CRANE_DEFAULTS = {
  /** 주행 최고 속도 (m/s) · 가속도 (m/s²). */
  travelSpeed: 2.5,
  travelAccel: 0.5,
  /** 승강 최고 속도 (m/s) · 가속도 (m/s²). */
  liftSpeed: 0.6,
  liftAccel: 0.6,
  /** 포크 출입 최고 속도 (m/s) · 가속도 (m/s²). */
  forkSpeed: 0.6,
  forkAccel: 0.8,
  /** 집기/놓기 한 번의 정착 시간 (s). */
  dwellSeconds: 0.5,
  /** 사이클 방식: single = 1건씩, dual = 입고 직후 출고. */
  cycleMode: "dual" as "single" | "dual",
  /** 통로 하나에 마주 보는 랙 줄 수 — 미확정(사용자 확인 필요), 기본 2줄. */
  rackLines: 2 as 1 | 2,
  /** 설정 입력 허용 범위. */
  limits: { railLength: [4, 120], mastHeight: [2, 40], speed: [0.1, 6], accel: [0.05, 3], dwell: [0, 10] },

  /** 모델 노드가 없을 때 쓰는 레일 길이 (m). 주행 범위 = 마스트 피벗이 갈 수 있는 z 길이. */
  railLength: 20,
  /** 모델 노드가 없을 때 쓰는 마스트 높이 (m, 캐리지 피벗 상한 y). */
  mastHeight: 8,
  /** 마스트 상단이 캐리지 상한보다 더 올라오는 높이 (m). */
  topClearance: 0.4,
  /** 캐리지 최저 자세에서 포크 데크 윗면 높이 (m). */
  carriageRestY: 0.15,
  /** 포크 데크 윗면 위로 팔레트 밑면이 놓이는 높이 (m, 포크 갈래 두께). */
  forkRestHeight: 0.05,
  /** 포크 한쪽 최대 돌출 (m). 통로 반폭 + 한 칸 깊이 기준(1-deep). 2-deep 랙에는 설정/모델로 키워야 한다. */
  forkStroke: 1.4,
  /** P&D 팔레트 밑면 중심의 통로 중심선에서의 거리 (m, 부호 = 포크가 뻗는 쪽) 와 높이 (m, 롤러 윗면). */
  pdSide: 1.25,
  pdHeight: 0.6,

  /** 플레이스홀더 치수 (m): 마스트 기둥 한 변, 두 기둥 사이 간격(Z), 주행 베이스 크기, 캐리지 데크 크기(X, Z). */
  mastSize: 0.3,
  mastSpacing: 1.3,
  baseSize: { x: 1.2, y: 0.25, z: 2.0 },
  deckSize: { x: 1.1, z: 1.0 },
  /** 포크 갈래: 길이(X)·두께(Y)·폭(Z)과 두 갈래 사이 간격(Z). */
  forkSize: { x: 1.3, y: 0.05, z: 0.12 },
  forkGap: 0.5,
  /** 레일 단면 (m) · 플레이스홀더 색. */
  railSize: 0.12,
  bodyColor: "#e6b422",
  frameColor: "#5b6573",
  forkColor: "#c9ced6",
} as const;

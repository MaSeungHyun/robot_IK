/** 프로젝트 폴더에 저장하는 미니맵 썸네일 설정. electron/projects.cjs 의 파일명·검증과 맞춘다. */
export const PROJECT_THUMBNAIL = {
  width: 480,
  height: 270,
  /** 카드(16:9) 썸네일 배경. 미니맵 색이 반투명 흰색이라 불투명한 어두운 바탕이 필요하다. */
  background: "#0f1114",
  mime: "image/webp",
  /** 평면 도형 위주라 0.9 면 선이 번지지 않고 수 KB 로 끝난다. */
  quality: 0.9,
  padding: 16,
  /** 읽을 때 상한(electron readThumbnail)과 같은 512KB. */
  maxBytes: 512 * 1024,
} as const;

/** 저장할 때 장면 둘레를 돌며 찍는 호버용 턴테이블 이미지. 가로로 이어 붙인 한 장(스프라이트)으로 저장한다. */
export const PROJECT_TURNTABLE = {
  /** 한 바퀴를 찍는 장수. 360 / frames 도 간격 (8장 = 45°) */
  frames: 8,
  /** 한 장의 크기. 카드(16:9)에 맞춘다. */
  width: 320,
  height: 180,
  /** 카메라 높이각(도). 위에서 내려다본다. */
  elevation: 35,
  /** 첫 장의 방위각(도) */
  startAzimuth: 45,
  fov: 50,
  /** 장면 경계 바깥 여유(m). 작을수록 가깝게 찍힌다 */
  margin: 0.8,
  /** 카메라 거리 배율. 1 이면 장면이 화면에 딱 맞고, 작을수록 더 가까이(일부가 잘릴 수 있음) 찍는다 */
  distanceScale: 1,
  quality: 0.8,
  /** 스프라이트 파일 상한. electron/projects.cjs 와 같은 1MB. */
  maxBytes: 1024 * 1024,
} as const;

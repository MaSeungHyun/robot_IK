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

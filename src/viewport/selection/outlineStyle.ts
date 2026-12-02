/** 선택 아웃라인 스타일 상수. 의존성 없는 모듈로 분리해 SelectionOutline ↔ SilhouetteOutlinePass 순환 import에서 초기화 순서 에러가 나지 않게 한다. */

/** 코어 양옆의 얇은 하늘색 선. 기본 선택 아웃라인 색이자, 커스텀 색이 없을 때 쓰는 옆선 색. */
// export const OUTLINE_COLOR = 0x7cc8ff;
export const OUTLINE_COLOR = 0x3c88ff;

/** 실루엣 가운데 코어 색 (얇고 선명한 흰색). */
export const OUTLINE_CORE_COLOR = 0xffffff;

/** 커스텀 아웃라인 색을 코어로 밝힐 때 흰색으로 섞는 비율. */
export const OUTLINE_CORE_MIX = 0.7;

/** 가운데 흰색 코어 두께 (CSS 픽셀). */
export const OUTLINE_CORE_WIDTH_PX = 1.25;

/** 코어 양옆 하늘색 선 두께 (CSS 픽셀, 한쪽 기준). 전체 폭은 코어 + 2*옆선. */
export const OUTLINE_SIDE_WIDTH_PX = 1.35;

/** 선 가장자리 안티앨리어싱 폭 (디바이스 픽셀). */
export const OUTLINE_AA_PX = 1;

/** 마스크 가장자리까지 거리 탐색 반경 (디바이스 픽셀). 선 반폭보다 여유 있게. */
export const OUTLINE_SEARCH_PX = 4;

/**
 * 가산 옆선을 부드럽게 클램프하는 계수. 0이면 순수 가산(흰색으로 클립), 1이면 스크린 블렌드.
 * 옆선은 이 값으로 하늘색 채도를 유지하고, 코어는 OUTLINE_CORE_ADD_CLAMP로 더 밝게 더한다.
 */
export const OUTLINE_ADD_CLAMP = 0.55;

/** 코어 가산 클램프. 낮을수록 흰색 선이 더 밝다. */
export const OUTLINE_CORE_ADD_CLAMP = 0.2;

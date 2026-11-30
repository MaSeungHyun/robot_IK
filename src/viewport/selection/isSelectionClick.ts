import type { ThreeEvent } from "@react-three/fiber";

/**
 * Left click that is not a camera/gizmo drag.
 * allowRepeated: 같은 지점을 연속으로 누르면 브라우저가 click.detail을 2, 3…으로 올린다.
 * 기본은 더블클릭(링크 선택, 재생 모드 상세 보기)과 겹치지 않게 detail===1만 통과시키고,
 * 겹친 설비 선택 순환처럼 연속 클릭이 필요할 때만 allowRepeated를 켠다.
 */
export function isSelectionClick(event: ThreeEvent<MouseEvent>, allowRepeated = false) {
  return event.button === 0 && event.delta <= 2 && (allowRepeated || event.detail <= 1);
}

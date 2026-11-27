import type { Camera, Object3D } from "three";

/** 링크 마크·경로처럼 톤매핑을 적용하지 않을 오버레이의 레이어 번호. WebGPU에서는 renderer/overlayCompositeWebGPU.ts가 합성 뒤에 덧그린다. */
export const OVERLAY_LAYER = 1;

/** 이 서브트리의 모든 오브젝트를 오버레이 레이어로 두고, 선택 아웃라인 마스크에서 제외한다. */
export function assignOverlayLayer(object: Object3D | null) {
  if (!object) return;
  object.traverse((node) => {
    node.layers.set(OVERLAY_LAYER);
    node.userData.noOutline = true;
  });
}

/** 콜백 동안 카메라에서 오버레이 레이어를 끈다 (아웃라인용 장면 렌더에서 마크가 AgX에 굽히지 않게). */
export function withoutOverlayLayer<T>(camera: Camera, fn: () => T): T {
  const previous = camera.layers.mask;
  camera.layers.disable(OVERLAY_LAYER);
  try {
    return fn();
  } finally {
    camera.layers.mask = previous;
  }
}

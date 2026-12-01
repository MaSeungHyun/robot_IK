import type { Camera, Material, Object3D } from "three";

/** 링크 마크·경로처럼 톤매핑을 적용하지 않을 오버레이의 레이어 번호. WebGPU에서는 renderer/overlayCompositeWebGPU.ts가 합성 뒤에 덧그린다. */
export const OVERLAY_LAYER = 1;

/** 오버레이 헬퍼 재질: 장면 조명·안개·AgX에 굽히지 않는다. */
export function applyOverlayMaterial(material: Material | Material[] | undefined) {
  for (const item of Array.isArray(material) ? material : material ? [material] : []) {
    item.toneMapped = false;
    (item as Material & { fog?: boolean }).fog = false;
  }
}

/**
 * 서브트리를 오버레이 레이어로 두고, 선택 아웃라인·그림자·조명 톤매핑에서 제외한다.
 * 자식이 바뀌면 다시 호출해야 한다.
 */
export function assignOverlayLayer(object: Object3D | null, skip?: Object3D | null) {
  if (!object) return;
  object.traverse((node) => {
    if (skip) {
      let cursor: Object3D | null = node;
      while (cursor) {
        if (cursor === skip) return;
        cursor = cursor.parent;
      }
    }
    node.layers.set(OVERLAY_LAYER);
    node.userData.noOutline = true;
    node.castShadow = false;
    node.receiveShadow = false;
    const material = (node as Object3D & { material?: Material | Material[] }).material;
    if (material) applyOverlayMaterial(material);
  });
}

/** TransformControls 등 자체 Raycaster가 오버레이 레이어의 피커를 맞추게 한다. */
export function enableOverlayRaycaster(raycaster: { layers: { enable(layer: number): void } } | null | undefined) {
  raycaster?.layers.enable(OVERLAY_LAYER);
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

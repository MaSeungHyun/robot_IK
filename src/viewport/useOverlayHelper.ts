import { useLayoutEffect, type RefObject } from "react";
import type { Object3D } from "three";
import { assignOverlayLayer, enableOverlayRaycaster } from "@/viewport/overlayLayer";

/** 매 커밋 후 서브트리를 오버레이 레이어로 다시 찍는다 (자식이 생겼을 때 레이어 0에 남지 않게). */
export function useOverlayHelper(ref: RefObject<Object3D | null>) {
  useLayoutEffect(() => {
    assignOverlayLayer(ref.current);
  });
}

/** TransformControls: 자식 기즈모·피커를 오버레이에 두고, 내부 레이캐스터가 그 레이어를 보게 한다. 붙은 설비는 건너뛴다. */
export function useTransformControlsOverlay(ref: { current: Object3D | null }) {
  useLayoutEffect(() => {
    const controls = ref.current;
    if (!controls) return;
    const maybe = controls as unknown as {
      object?: Object3D;
      raycaster?: { layers: { enable(layer: number): void } };
    };
    assignOverlayLayer(controls, maybe.object ?? null);
    enableOverlayRaycaster(maybe.raycaster);
  });
}

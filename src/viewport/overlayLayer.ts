import type { Camera, Object3D, Scene } from "three";

/** 링크 마크·경로처럼 톤매핑을 적용하지 않을 오버레이의 레이어 번호. */
export const OVERLAY_LAYER = 1;

/** 이 서브트리의 모든 오브젝트를 오버레이 레이어로 두고, 선택 아웃라인 마스크에서 제외한다. */
export function assignOverlayLayer(object: Object3D | null) {
  if (!object) return;
  object.traverse((node) => {
    node.layers.set(OVERLAY_LAYER);
    node.userData.noOutline = true;
  });
}

type OverlayRenderer = {
  autoClear: boolean;
  getRenderTarget(): unknown;
  setRenderTarget(target: unknown): void;
  render(scene: Scene, camera: Camera): void;
  /** three 내부 API: 세 번째 인자가 false이면 톤매핑·색공간용 중간 프레임버퍼를 건너뛰고 캔버스에 바로 그린다. */
  _renderScene?(scene: Object3D, camera: Camera, useFrameBufferTarget?: boolean): unknown;
};

/**
 * 이미 그려진 캔버스 위에 오버레이 레이어만 덧그린다. 중간 프레임버퍼(AgX 블릿)를 거치면
 * 마크 색이 다시 톤매핑되거나 장면 전체가 덮이므로, `_renderScene(..., false)`로 캔버스에 직접 그린다.
 * 각 머티리얼의 `toneMapped={false}`와 출력 색공간 변환은 그대로 적용된다.
 */
export function renderOverlayLayer(renderer: OverlayRenderer, scene: Scene, camera: Camera) {
  const previousMask = camera.layers.mask;
  const previousAutoClear = renderer.autoClear;
  const previousTarget = renderer.getRenderTarget();
  camera.layers.mask = 0;
  camera.layers.enable(OVERLAY_LAYER);
  renderer.autoClear = false;
  renderer.setRenderTarget(null);
  try {
    if (renderer._renderScene) renderer._renderScene(scene, camera, false);
    else renderer.render(scene, camera);
  } finally {
    renderer.autoClear = previousAutoClear;
    if (renderer.getRenderTarget() !== previousTarget) renderer.setRenderTarget(previousTarget);
    camera.layers.mask = previousMask;
  }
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

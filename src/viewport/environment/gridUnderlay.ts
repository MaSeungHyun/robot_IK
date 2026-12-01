import { AddEquation, CustomBlending, OneMinusSrcAlphaFactor, OneFactor, SrcAlphaFactor, type Material } from "three";

/**
 * 격자·축은 아주 큰 평면/선(수천 m)이라 삼각형 꼭짓점이 카메라에서 멀다. 이런 큰 프리미티브는 깊이 보간 오차가
 * 수 cm~수십 cm까지 커서, 바닥(y=0.003)과의 깊이 비교가 카메라 위치에 따라 맞기도 틀리기도 한다
 * (격자를 바닥 20cm 아래로 내려도 바닥 위로 비쳐 보임). 그래서 깊이 검사에 기대지 않고 순서로 해결한다:
 * 불투명 큐 맨 앞에서 깊이 검사 없이 먼저 그리고, 이후 불투명 바닥·설비가 그 위를 그대로 덮는다.
 */
/** 격자가 가장 먼저 그려지도록 하는 renderOrder (바닥·설비는 0). */
export const UNDERLAY_GRID_RENDER_ORDER = -2;
/** 월드 축 선 renderOrder. 격자 바로 뒤, 바닥·설비보다는 앞. */
export const UNDERLAY_AXES_RENDER_ORDER = -1;

/**
 * 재질을 "먼저 그리는 반투명"으로 만든다. transparent=false 면 three 가 불투명 큐에 넣어 renderOrder 순으로
 * 바닥보다 먼저 그리고, 블렌딩은 CustomBlending 으로 직접 지정해 알파 합성은 유지한다(WebGL·WebGPU 모두).
 * 깊이 검사·쓰기는 끈다: 큰 프리미티브의 깊이 오차와 축 선끼리의 z-fighting 을 모두 피한다.
 */
export function applyGridUnderlay(material: Material | Material[] | undefined) {
  for (const item of Array.isArray(material) ? material : material ? [material] : []) {
    item.transparent = false;
    item.blending = CustomBlending;
    item.blendEquation = AddEquation;
    item.blendSrc = SrcAlphaFactor;
    item.blendDst = OneMinusSrcAlphaFactor;
    item.blendSrcAlpha = OneFactor;
    item.blendDstAlpha = OneMinusSrcAlphaFactor;
    item.depthTest = false;
    item.depthWrite = false;
    item.toneMapped = false;
    (item as typeof item & { fog?: boolean }).fog = false;
    item.polygonOffset = false;
    item.needsUpdate = true;
  }
}

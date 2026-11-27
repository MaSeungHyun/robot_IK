import { Color, HalfFloatType, NormalBlending, RenderTarget, Vector2, type Camera, type Scene } from "three";
import { Fn, float, max, sRGBTransferOETF, texture, uv, vec4 } from "three/tsl";
import { NodeMaterial, QuadMesh } from "three/webgpu";
import { OVERLAY_LAYER } from "@/viewport/overlayLayer";

/**
 * WebGPU 전용: 오버레이 레이어(링크 경로·마크)를 AgX 합성 뒤 캔버스에 덧그린다.
 *
 * three r186 WebGPURenderer는 톤매핑·출력 색공간 변환을 머티리얼마다 하지 않고, 내부 프레임버퍼를 캔버스로 옮기는
 * 마지막 블릿에서만 한다. 예전처럼 `_renderScene(..., false)`로 캔버스에 바로 그리면 그 변환이 통째로 빠져
 * 선형 값이 그대로 화면에 찍혔다 (#5ef6ff → 약 #1cebff, #ffb347 → 약 #ff7311: 어둡고 탁함). WebGL은 후처리 출력에서
 * sRGB로 인코딩되어 밝게 보였다. 그래서 오버레이를 먼저 투명 렌더 타깃에 그리고, sRGB로 인코딩해 캔버스에 합성한다.
 */

/** 알파로 나눌 때 0 나눗셈을 막는 하한. */
const MIN_ALPHA = 1e-4;

type OverlayRenderer = {
  autoClear: boolean;
  samples: number;
  getRenderTarget(): unknown;
  setRenderTarget(target: unknown): void;
  getDrawingBufferSize(target: Vector2): Vector2;
  getClearColor(target: Color): Color;
  getClearAlpha(): number;
  setClearColor(color: Color | number, alpha?: number): void;
  render(scene: Scene, camera: Camera): void;
  /** three 내부 API: 세 번째 인자가 false이면 내부 프레임버퍼(AgX 블릿)를 건너뛰고 캔버스에 바로 그린다. */
  _renderScene(scene: object, camera: Camera, useFrameBufferTarget?: boolean): unknown;
};

const drawing = new Vector2();
const clearColor = new Color();
let target: RenderTarget | null = null;
let quad: QuadMesh | null = null;
let source: ReturnType<typeof texture> | null = null;

function overlayTarget(width: number, height: number, samples: number) {
  if (target && target.samples !== samples) {
    target.dispose();
    target = null;
  }
  // HalfFloat: 블렌딩 결과(선형)를 sRGB로 옮기기 전까지 정밀도를 유지한다. MSAA는 캔버스와 같은 샘플 수.
  target ??= new RenderTarget(width, height, { type: HalfFloatType, samples });
  if (target.width !== width || target.height !== height) target.setSize(width, height);
  return target;
}

function compositeQuad(rt: RenderTarget) {
  if (quad && source) {
    source.value = rt.texture;
    return quad;
  }
  const material = new NodeMaterial();
  // 타깃은 투명(0) 위에 일반 블렌딩으로 그려져 rgb가 알파로 곱해져 있다: 알파로 나눠 원래 선형 색을 되찾고 sRGB 인코딩.
  const tex = (source = texture(rt.texture));
  material.fragmentNode = Fn(() => {
    const sample = tex.sample(uv());
    const linear = sample.rgb.div(max(sample.a, float(MIN_ALPHA)));
    // sRGBTransferOETF의 반환 타입 선언이 untyped Node라 입력과 같은 vec3로 맞춘다.
    const encoded = sRGBTransferOETF(linear) as unknown as typeof linear;
    return vec4(encoded, sample.a);
  })();
  material.toneMapped = false;
  material.fog = false;
  material.transparent = true;
  material.blending = NormalBlending;
  material.depthTest = false;
  material.depthWrite = false;
  quad = new QuadMesh(material);
  return quad;
}

/** 오버레이 레이어만 투명 타깃에 그린 뒤 sRGB로 인코딩해 현재 캔버스 위에 합성한다. */
export function renderOverlayWebGPU(renderer: OverlayRenderer, scene: Scene, camera: Camera) {
  renderer.getDrawingBufferSize(drawing);
  const rt = overlayTarget(Math.max(1, Math.floor(drawing.x)), Math.max(1, Math.floor(drawing.y)), renderer.samples);
  const previousMask = camera.layers.mask;
  const previousAutoClear = renderer.autoClear;
  const previousTarget = renderer.getRenderTarget();
  const previousBackground = scene.background;
  renderer.getClearColor(clearColor);
  const previousAlpha = renderer.getClearAlpha();
  try {
    // 배경이 Color면 three가 강제로 지우고 칠한다: 오버레이 타깃은 투명해야 하므로 잠시 뗀다.
    scene.background = null;
    camera.layers.mask = 0;
    camera.layers.enable(OVERLAY_LAYER);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.render(scene, camera);

    renderer.setRenderTarget(null);
    renderer.autoClear = false;
    const mesh = compositeQuad(rt);
    renderer._renderScene(mesh, mesh.camera, false);
  } finally {
    scene.background = previousBackground;
    camera.layers.mask = previousMask;
    renderer.setClearColor(clearColor, previousAlpha);
    renderer.autoClear = previousAutoClear;
    if (renderer.getRenderTarget() !== previousTarget) renderer.setRenderTarget(previousTarget);
  }
}

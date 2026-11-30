import { Color, HalfFloatType, Mesh, NormalBlending, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget, type Camera, type Scene as ThreeScene, type WebGLRenderer } from "three";
import { OVERLAY_LAYER } from "@/viewport/overlayLayer";

/**
 * WebGL 전용: 오버레이 레이어(링크 경로·마크)를 AgX·블룸 합성 뒤 캔버스에 덧그린다.
 *
 * WebGPU는 renderer/overlayCompositeWebGPU.ts가 오버레이를 투명 HalfFloat 타깃에 그린 뒤 sRGB로 인코딩해
 * 캔버스에 합성한다(톤매핑 없음, 장면 깊이에 가리지 않음). WebGL은 기본적으로 EffectComposer 본패스에
 * 오버레이가 섞여 AgX에 굽히고, 출력 색공간이 Linear라 sRGB 인코딩도 빠져 WebGPU보다 어둡고 탁하게 보였다.
 * 같은 합성 경로를 WebGL에도 둔다.
 */

/** 알파로 나눌 때 0 나눗셈을 막는 하한. */
const MIN_ALPHA = 1e-4;

/** sRGB OETF 선형 구간 임계값 (IEC 61966-2-1). */
const SRGB_OETF_THRESHOLD = 0.0031308;
/** sRGB OETF 선형 구간 기울기. */
const SRGB_OETF_LINEAR_SCALE = 12.92;
/** sRGB OETF 감마 구간 계수. */
const SRGB_OETF_GAMMA_SCALE = 1.055;
/** sRGB OETF 감마 지수 1/2.4. */
const SRGB_OETF_GAMMA = 0.4166667;
/** sRGB OETF 감마 구간 오프셋. */
const SRGB_OETF_GAMMA_OFFSET = 0.055;

type OverlayRenderer = WebGLRenderer;

const drawing = new Vector2();
const clearColor = new Color();
const viewport = new Vector4();
const scissor = new Vector4();
let target: WebGLRenderTarget | null = null;
let quad: Mesh | null = null;
let material: ShaderMaterial | null = null;
const quadScene = new Scene();
const quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

function overlayTarget(width: number, height: number, samples: number) {
  if (target && target.samples !== samples) {
    target.dispose();
    target = null;
  }
  // HalfFloat: 블렌딩 결과(선형)를 sRGB로 옮기기 전까지 정밀도를 유지한다. MSAA는 후처리와 같은 샘플 수.
  target ??= new WebGLRenderTarget(width, height, { type: HalfFloatType, samples, depthBuffer: true });
  if (target.width !== width || target.height !== height) target.setSize(width, height);
  return target;
}

function compositeQuad(rt: WebGLRenderTarget) {
  if (material && quad) {
    material.uniforms.tOverlay.value = rt.texture;
    return quad;
  }
  material = new ShaderMaterial({
    uniforms: { tOverlay: { value: rt.texture } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D tOverlay;
      varying vec2 vUv;
      void main() {
        vec4 sample = texture2D(tOverlay, vUv);
        vec3 linear = sample.rgb / max(sample.a, float(${MIN_ALPHA}));
        vec3 encoded;
        encoded.r = linear.r <= ${SRGB_OETF_THRESHOLD} ? ${SRGB_OETF_LINEAR_SCALE} * linear.r : ${SRGB_OETF_GAMMA_SCALE} * pow(linear.r, ${SRGB_OETF_GAMMA}) - ${SRGB_OETF_GAMMA_OFFSET};
        encoded.g = linear.g <= ${SRGB_OETF_THRESHOLD} ? ${SRGB_OETF_LINEAR_SCALE} * linear.g : ${SRGB_OETF_GAMMA_SCALE} * pow(linear.g, ${SRGB_OETF_GAMMA}) - ${SRGB_OETF_GAMMA_OFFSET};
        encoded.b = linear.b <= ${SRGB_OETF_THRESHOLD} ? ${SRGB_OETF_LINEAR_SCALE} * linear.b : ${SRGB_OETF_GAMMA_SCALE} * pow(linear.b, ${SRGB_OETF_GAMMA}) - ${SRGB_OETF_GAMMA_OFFSET};
        gl_FragColor = vec4(encoded, sample.a);
      }`,
    transparent: true,
    blending: NormalBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  quadScene.add(quad);
  return quad;
}

/** 오버레이 레이어만 투명 타깃에 그린 뒤 sRGB로 인코딩해 현재 캔버스 위에 합성한다. */
export function renderOverlayWebGL(renderer: OverlayRenderer, scene: ThreeScene, camera: Camera, samples = 0) {
  renderer.getDrawingBufferSize(drawing);
  const rt = overlayTarget(Math.max(1, Math.floor(drawing.x)), Math.max(1, Math.floor(drawing.y)), samples);
  const previousMask = camera.layers.mask;
  const previousAutoClear = renderer.autoClear;
  const previousTarget = renderer.getRenderTarget();
  const previousBackground = scene.background;
  renderer.getClearColor(clearColor);
  const previousAlpha = renderer.getClearAlpha();
  renderer.getViewport(viewport);
  renderer.getScissor(scissor);
  const previousScissorTest = renderer.getScissorTest();
  try {
    // 배경이 Color면 three가 강제로 지우고 칠한다: 오버레이 타깃은 투명해야 하므로 잠시 뗀다.
    scene.background = null;
    camera.layers.mask = 0;
    camera.layers.enable(OVERLAY_LAYER);
    // 기즈모가 남긴 시저·뷰포트를 풀고 전체 드로잉 버퍼에 그린다.
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, drawing.x, drawing.y);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.render(scene, camera);

    // setRenderTarget(null)이 MSAA 타깃을 해석(resolve)한 뒤 캔버스에 합성한다.
    renderer.setRenderTarget(null);
    renderer.autoClear = false;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, drawing.x, drawing.y);
    compositeQuad(rt);
    renderer.render(quadScene, quadCamera);
  } finally {
    scene.background = previousBackground;
    camera.layers.mask = previousMask;
    renderer.setClearColor(clearColor, previousAlpha);
    renderer.autoClear = previousAutoClear;
    renderer.setViewport(viewport);
    renderer.setScissor(scissor);
    renderer.setScissorTest(previousScissorTest);
    if (renderer.getRenderTarget() !== previousTarget) renderer.setRenderTarget(previousTarget);
  }
}

/** 렌더러 전환·언마운트 때 타깃과 쿼드 자원을 해제한다. */
export function disposeOverlayWebGL() {
  if (quad) {
    quadScene.remove(quad);
    quad.geometry.dispose();
    quad = null;
  }
  material?.dispose();
  material = null;
  target?.dispose();
  target = null;
}

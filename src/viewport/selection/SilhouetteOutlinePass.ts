import {
  Bone,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DepthStencilFormat,
  DepthTexture,
  DoubleSide,
  Group,
  HalfFloatType,
  InstancedMesh,
  Mesh,
  NearestFilter,
  NoBlending,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Skeleton,
  SkinnedMesh,
  UnsignedInt248Type,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Material,
  type Object3D,
  type Texture,
  type TextureDataType,
  type WebGLRenderer,
} from "three";
import { Pass } from "postprocessing";
import { compileInBatches } from "@/lib/three/compileInBatches";
import { isWebGPURenderer } from "@/viewport/renderer/createRenderer";
import { trackGpuJob } from "@/lib/three/rendererLifecycle";
import {
  OUTLINE_ADD_CLAMP,
  OUTLINE_AA_PX,
  OUTLINE_CORE_ADD_CLAMP,
  OUTLINE_CORE_WIDTH_PX,
  OUTLINE_SEARCH_PX,
  OUTLINE_SIDE_WIDTH_PX,
} from "@/viewport/selection/outlineStyle";
import {
  hasActiveOutlines,
  registeredOutlines,
  type SelectionOutline,
} from "@/viewport/selection/SelectionOutline";

/** Self-surface depth slop as a fraction of |view Z|, so the selected object is not discarded against its own depth. */
const DEPTH_BIAS = 0.002;

const clearColor = new Color();

type AnyRenderer = {
  getRenderTarget(): unknown;
  setRenderTarget(target: unknown): void;
  getDrawingBufferSize(v: Vector2): Vector2;
  getPixelRatio(): number;
  toneMapping: number;
  autoClear: boolean;
  getClearColor(c: Color): Color;
  getClearAlpha(): number;
  setClearColor(c: Color | number, a?: number): void;
  clear(): void;
  render(scene: Scene, camera: Camera): void;
};

const MASK_VERT = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
varying float vViewZ;
void main() {
  #include <batching_vertex>
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vViewZ = mvPosition.z;
}
`;

const MASK_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 resolution;
uniform vec2 cameraNearFar;
uniform float isPerspective;
varying float vViewZ;

float perspectiveDepthToViewZ(const in float invClipZ, const in float near, const in float far) {
  return (near * far) / ((far - near) * invClipZ - far);
}
float orthographicDepthToViewZ(const in float linearClipZ, const in float near, const in float far) {
  return linearClipZ * (near - far) - near;
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  float sceneDepth = texture2D(tDepth, uv).r;
  float near = cameraNearFar.x;
  float far = cameraNearFar.y;
  float sceneViewZ = isPerspective > 0.5
    ? perspectiveDepthToViewZ(sceneDepth, near, far)
    : orthographicDepthToViewZ(sceneDepth, near, far);
  float eps = max(1e-4, abs(vViewZ) * 0.002);
  if (vViewZ < sceneViewZ - eps) discard;
  // r = coverage, g = view Z (for depth-crease strokes inside the selection).
  gl_FragColor = vec4(1.0, vViewZ, 0.0, 1.0);
}
`;

const COMPOSITE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tMask;
uniform vec2 texelSize;
uniform vec3 glowColor;
uniform vec3 coreColor;
uniform float coreWidth;
uniform float sideWidth;
varying vec2 vUv;

vec4 sampleMask(vec2 uv) {
  return texture2D(tMask, clamp(uv, 0.0, 1.0));
}

/** Signed distance (px) to the outer mask edge or an internal depth crease. Negative inside. */
float edgeDistance(vec2 uv) {
  vec4 self = sampleMask(uv);
  bool inside = self.r > 0.5;
  float z0 = self.g;
  float thresh = max(0.03, abs(z0) * 0.003);
  float dist = ${OUTLINE_SEARCH_PX.toFixed(1)};
  for (int d = 0; d < 12; d++) {
    float a = 6.28318530718 * (float(d) + 0.5) / 12.0;
    vec2 dir = vec2(cos(a), sin(a));
    float zPrev = z0;
    float zPrev2 = z0;
    for (int s = 1; s <= ${OUTLINE_SEARCH_PX}; s++) {
      vec4 probe = sampleMask(uv + dir * float(s) * texelSize);
      bool cover = probe.r > 0.5;
      if (cover != inside) {
        dist = min(dist, float(s) - 0.5);
        break;
      }
      if (inside && cover && s >= 2 && abs(zPrev2 + probe.g - 2.0 * zPrev) > thresh) {
        dist = min(dist, float(s) - 1.0);
        break;
      }
      zPrev2 = zPrev;
      zPrev = probe.g;
    }
  }
  return inside ? -dist : dist;
}

void main() {
  vec4 scene = texture2D(tScene, vUv);
  float sd = abs(edgeDistance(vUv));
  float aa = ${OUTLINE_AA_PX.toFixed(2)};
  float halfCore = coreWidth * 0.5;
  float outer = halfCore + sideWidth;
  float core = 1.0 - smoothstep(halfCore - aa * 0.5, halfCore + aa * 0.5, sd);
  float band = 1.0 - smoothstep(outer - aa * 0.5, outer + aa * 0.5, sd);
  float side = max(band - core, 0.0);
  // Soft-clamped add: sky-blue sides, then a sharp white core on top.
  // Keep coverage in the alpha so the stroke stays visible over a transparent
  // clear / grid-gap (scene.a == 0).
  vec3 sideAdd = glowColor * side;
  vec3 coreAdd = coreColor * core;
  vec3 result = scene.rgb + sideAdd * (1.0 - scene.rgb * ${OUTLINE_ADD_CLAMP.toFixed(2)});
  result = result + coreAdd * (1.0 - result * ${OUTLINE_CORE_ADD_CLAMP.toFixed(2)});
  float coverage = max(side, core);
  gl_FragColor = vec4(result, max(scene.a, coverage));
}
`;

const COPY_FRAG = /* glsl */ `
uniform sampler2D tScene;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(tScene, vUv);
}
`;

let maskMat: ShaderMaterial | null = null;
let compositeMat: ShaderMaterial | null = null;
let copyMat: ShaderMaterial | null = null;

function maskMaterial() {
  return (maskMat ??= new ShaderMaterial({
    name: "SilhouetteOutline.mask",
    uniforms: {
      tDepth: { value: null },
      resolution: { value: new Vector2(1, 1) },
      cameraNearFar: { value: new Vector2(0.1, 1000) },
      isPerspective: { value: 1 },
    },
    vertexShader: MASK_VERT,
    fragmentShader: MASK_FRAG,
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: NoBlending,
  }));
}

function compositeMaterial() {
  return (compositeMat ??= new ShaderMaterial({
    name: "SilhouetteOutline.composite",
    uniforms: {
      tScene: { value: null },
      tMask: { value: null },
      texelSize: { value: new Vector2(1, 1) },
      glowColor: { value: new Color() },
      coreColor: { value: new Color() },
      coreWidth: { value: 1 },
      sideWidth: { value: 1 },
    },
    vertexShader: COMPOSITE_VERT,
    fragmentShader: COMPOSITE_FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: NoBlending,
  }));
}

function copyMaterial() {
  return (copyMat ??= new ShaderMaterial({
    name: "SilhouetteOutline.copy",
    uniforms: { tScene: { value: null } },
    vertexShader: COMPOSITE_VERT,
    fragmentShader: COPY_FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: NoBlending,
  }));
}

/** Shader materials compiled at startup (factory warm-up). */
export function outlineWarmupMaterials(): Material[] {
  return [maskMaterial(), compositeMaterial(), copyMaterial()];
}

function bindMask(depth: Texture, resolution: Vector2, camera: Camera) {
  const material = maskMaterial();
  material.uniforms.tDepth.value = depth;
  material.uniforms.resolution.value.copy(resolution);
  const frustum = camera as Camera & { near: number; far: number };
  material.uniforms.cameraNearFar.value.set(frustum.near, frustum.far);
  material.uniforms.isPerspective.value = (camera as PerspectiveCamera).isPerspectiveCamera ? 1 : 0;
}

function bindComposite(outline: SelectionOutline, scene: Texture, mask: Texture, resolution: Vector2, dpr: number) {
  const material = compositeMaterial();
  material.uniforms.tScene.value = scene;
  material.uniforms.tMask.value = mask;
  material.uniforms.texelSize.value.set(1 / Math.max(resolution.x, 1), 1 / Math.max(resolution.y, 1));
  material.uniforms.glowColor.value.copy(outline.glow);
  material.uniforms.coreColor.value.copy(outline.core);
  material.uniforms.coreWidth.value = OUTLINE_CORE_WIDTH_PX * dpr;
  material.uniforms.sideWidth.value = OUTLINE_SIDE_WIDTH_PX * dpr;
}

function makeMaskTarget(width: number, height: number) {
  const target = new WebGLRenderTarget(Math.max(width, 1), Math.max(height, 1), {
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  target.texture.generateMipmaps = false;
  target.texture.name = "SilhouetteOutline.mask";
  return target;
}

function makeColorTarget(width: number, height: number, type: TextureDataType) {
  const target = new WebGLRenderTarget(Math.max(width, 1), Math.max(height, 1), {
    type,
    depthBuffer: false,
    stencilBuffer: false,
  });
  target.texture.generateMipmaps = false;
  target.texture.name = "SilhouetteOutline.accum";
  return target;
}

/**
 * WebGL composer pass: after tone mapping, render a depth-tested selection mask and composite
 * a thin white core with a sky-blue line on each side of the visible outer silhouette.
 */
export class SilhouetteOutlinePass extends Pass {
  needsDepthTexture = true;
  needsSwap = true;

  private depth: Texture | null = null;
  private maskRT = makeMaskTarget(1, 1);
  private accumRT = makeColorTarget(1, 1, HalfFloatType);
  private resolution = new Vector2(1, 1);
  private _mainCamera: Camera | null = null;

  constructor() {
    super("SilhouetteOutlinePass");
    this.fullscreenMaterial = copyMaterial();
  }

  set mainCamera(camera: Camera) {
    this._mainCamera = camera;
  }

  setDepthTexture(depthTexture: Texture) {
    this.depth = depthTexture;
  }


  setSize(width: number, height: number) {
    const nextWidth = Math.max(width, 1);
    const nextHeight = Math.max(height, 1);
    if (this.resolution.x === nextWidth && this.resolution.y === nextHeight) return;
    this.resolution.set(nextWidth, nextHeight);
    this.maskRT.setSize(nextWidth, nextHeight);
    this.accumRT.setSize(nextWidth, nextHeight);
  }

  initialize(_renderer: WebGLRenderer, _alpha: boolean, frameBufferType: number) {
    const { x, y } = this.resolution;
    this.accumRT.dispose();
    this.accumRT = makeColorTarget(x, y, frameBufferType as TextureDataType);
  }

  render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget | null, outputBuffer: WebGLRenderTarget | null) {
    const camera = this._mainCamera;
    const dest = this.renderToScreen ? null : outputBuffer;
    const list = registeredOutlines().filter((outline) => outline.active);
    if (!camera || !this.depth || !inputBuffer || !list.length) {
      this.fullscreenMaterial = copyMaterial();
      copyMaterial().uniforms.tScene.value = inputBuffer?.texture ?? null;
      renderer.setRenderTarget(dest);
      renderer.render(this.scene, this.camera);
      return;
    }

    const previousTarget = renderer.getRenderTarget();
    const previousAutoClear = renderer.autoClear;
    renderer.getClearColor(clearColor);
    const previousAlpha = renderer.getClearAlpha();

    bindMask(this.depth, this.resolution, camera);
    const dpr = renderer.getPixelRatio();
    let src = inputBuffer.texture;
    for (let i = 0; i < list.length; i++) {
      const outline = list[i];
      outline.prepareMask();
      outline.applyMaskMaterial(maskMaterial());
      renderer.setRenderTarget(this.maskRT);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = true;
      renderer.clear();
      renderer.autoClear = false;
      renderer.render(outline.maskScene, camera);

      bindComposite(outline, src, this.maskRT.texture, this.resolution, dpr);
      this.fullscreenMaterial = compositeMaterial();
      renderer.setRenderTarget(i === list.length - 1 ? dest : this.accumRT);
      renderer.render(this.scene, this.camera);
      src = this.accumRT.texture;
    }

    renderer.setClearColor(clearColor, previousAlpha);
    renderer.autoClear = previousAutoClear;
    if (renderer.getRenderTarget() !== previousTarget) renderer.setRenderTarget(previousTarget);
  }

  dispose() {
    this.maskRT.dispose();
    this.accumRT.dispose();
  }
}

type GpuApi = {
  render(renderer: AnyRenderer, scene: Scene, camera: Camera): void;
  composite(renderer: AnyRenderer): void;
  materials(): Material[];
  warm(renderer: AnyRenderer, camera: Camera, root: Object3D | null, scene: Object3D | null): Promise<void>;
};

let gpu: GpuApi | null = null;
let gpuLoading: Promise<GpuApi> | null = null;

/** Compile TSL outline materials ahead of the first selected frame under WebGPU. */
export function preloadWebGPUOutlines() {
  gpuLoading ??= import("./silhouetteOutlineWebGPU").then((mod) => {
    gpu = mod.createWebGPUOutline({ DEPTH_BIAS, bindCssWidths });
    return gpu;
  });
  return gpuLoading;
}

function bindCssWidths(core: { value: number }, side: { value: number }, dpr: number) {
  core.value = OUTLINE_CORE_WIDTH_PX * dpr;
  side.value = OUTLINE_SIDE_WIDTH_PX * dpr;
}

/**
 * When a selection is active, render the scene into a color+depth target, mask the visible
 * silhouette, composite the glow, and blit to the canvas. Falls back to a plain render until
 * the TSL module is ready, and whenever nothing is selected.
 */

/** Kept alive so compiled outline programs are not dropped after warm-up. */
const outlineWarmupKeep: Object3D[] = [];
let outlineWarmupGroup: Group | null = null;
let outlineWarmupDepth: DepthTexture | null = null;

function warmupBareGeometry() {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1]), 2));
  return geometry;
}

function warmupSkinnedGeometry() {
  const geometry = new BoxGeometry();
  const count = geometry.getAttribute("position").count;
  const skinIndex = new BufferAttribute(new Uint16Array(count * 4), 4);
  const skinWeight = new BufferAttribute(new Float32Array(count * 4), 4);
  for (let i = 0; i < count; i++) skinWeight.setXYZW(i, 1, 0, 0, 0);
  geometry.setAttribute("skinIndex", skinIndex);
  geometry.setAttribute("skinWeight", skinWeight);
  return geometry;
}

function warmupMorphGeometry() {
  const geometry = new BoxGeometry();
  geometry.morphAttributes.position = [geometry.getAttribute("position").clone()];
  return geometry;
}

/**
 * Stand-in meshes for every mask-program variant used at runtime (plain, no-normal, skinned, morph).
 * Shared and never disposed, so startup compile stays cached when a real object is first selected.
 */
export function outlineWarmupRoot(material: Material) {
  if (outlineWarmupGroup) {
    outlineWarmupGroup.traverse((node) => {
      const mesh = node as Mesh;
      if (mesh.isMesh) mesh.material = material;
    });
    return outlineWarmupGroup;
  }
  const root = new Group();
  root.name = "SilhouetteOutline.warmup";
  const bone = new Bone();
  const skinned = new SkinnedMesh(warmupSkinnedGeometry(), material);
  skinned.bind(new Skeleton([bone]));
  const morph = new Mesh(warmupMorphGeometry(), material);
  morph.morphTargetInfluences = [0];
  const instanced = new InstancedMesh(new BoxGeometry(), material, 1);
  instanced.frustumCulled = false;
  root.add(new Mesh(new BoxGeometry(), material), new Mesh(warmupBareGeometry(), material), skinned, morph, instanced);
  outlineWarmupGroup = root;
  outlineWarmupKeep.push(root, bone);
  return root;
}

function stencilDepthTexture() {
  if (outlineWarmupDepth) return outlineWarmupDepth;
  const depth = new DepthTexture(1, 1);
  depth.format = DepthStencilFormat;
  depth.type = UnsignedInt248Type;
  depth.name = "SilhouetteOutline.warmDepth";
  outlineWarmupDepth = depth;
  return depth;
}

/**
 * Compile mask (plain / skinned / morph) and composite / copy programs, and under WebGPU allocate
 * the full-size outline render targets, at startup. First selection then reuses the cache instead of
 * hitching on a synchronous program link or RT allocation.
 */
export async function warmOutlinePrograms(gl: WebGLRenderer, camera: Camera, scene: Object3D | null = null) {
  if (isWebGPURenderer(gl)) {
    const api = await preloadWebGPUOutlines();
    const root = outlineWarmupRoot(api.materials()[0]);
    // WebGPU: also the real scene into the outline's scene target (its own pipelines, separate from the canvas).
    await trackGpuJob(gl, api.warm(gl, camera, root, scene));
    return;
  }
  const mask = maskMaterial();
  mask.uniforms.tDepth.value = stencilDepthTexture();
  const root = outlineWarmupRoot(mask);
  const maskScene = new Scene();
  maskScene.add(root);
  const overlay = new Scene();
  const plane = new PlaneGeometry(2, 2);
  overlay.add(new Mesh(plane, compositeMaterial()), new Mesh(plane, copyMaterial()));
  outlineWarmupKeep.push(maskScene, overlay);
  const offscreen = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const previousTarget = gl.getRenderTarget();
  try {
    await compileInBatches(
      gl,
      camera,
      [{ scene: maskScene }, { scene: overlay }],
      () => gl.setRenderTarget(offscreen),
      () => gl.setRenderTarget(previousTarget),
    );
    // Last composer pass draws to the canvas; compile that program variant too.
    await compileInBatches(
      gl,
      camera,
      [{ scene: overlay }],
      () => gl.setRenderTarget(null),
      () => gl.setRenderTarget(previousTarget),
    );
  } finally {
    // 워밍업용 1x1 더미 깊이를 공유 마스크 머티리얼에 남기지 않는다 (실제 프레임은 bindMask 로 다시 바인딩).
    mask.uniforms.tDepth.value = null;
    offscreen.dispose();
    if (gl.getRenderTarget() !== previousTarget) gl.setRenderTarget(previousTarget);
  }
}

/**
 * Idle re-warm under WebGPU after models load or equipment is placed: new objects / instanced batches get
 * new render objects, whose scene-target pipelines would otherwise be built on the next selected frame.
 */
export async function rewarmWebGPUOutlineScene(gl: object, scene: Object3D, camera: Camera) {
  const api = await preloadWebGPUOutlines();
  await trackGpuJob(gl, api.warm(gl as unknown as AnyRenderer, camera, null, scene));
}

/** WebGPU 아웃라인 패스가 예외를 던진 뒤 다시 시도하기까지 기다리는 시간 (ms). 한 번의 일시 오류로 영구히 꺼지지 않게 한다. */
const OUTLINE_RETRY_MS = 3000;
/** 연속 실패가 이 횟수에 이르면 렌더러가 바뀔 때까지 아웃라인을 끈다 (재시도마다 생기는 멈춤 반복 방지). */
const OUTLINE_MAX_FAILURES = 3;
let outlineRetryAt = 0;
let outlineFailures = 0;
/** 실패 횟수를 세고 있는 렌더러. 렌더러가 바뀌면(WebGL <-> WebGPU 전환) 카운터를 초기화한다 */
let outlineFailureRenderer: object | null = null;

export function renderWebGPUOutlines(renderer: AnyRenderer, scene: Scene, camera: Camera) {
  if (!hasActiveOutlines()) {
    renderer.render(scene, camera);
    return;
  }
  if (!gpu) {
    void preloadWebGPUOutlines();
    renderer.render(scene, camera);
    return;
  }
  if (outlineFailureRenderer !== renderer) {
    outlineFailureRenderer = renderer;
    outlineFailures = 0;
    outlineRetryAt = 0;
  }
  if (outlineFailures >= OUTLINE_MAX_FAILURES || performance.now() < outlineRetryAt) {
    renderer.render(scene, camera);
    return;
  }
  try {
    gpu.render(renderer, scene, camera);
    outlineFailures = 0;
  } catch (error) {
    outlineFailures++;
    // Keep the scene drawing (without outline) instead of freezing on every later frame.
    outlineRetryAt = performance.now() + OUTLINE_RETRY_MS;
    if (outlineFailures >= OUTLINE_MAX_FAILURES)
      console.error("[WebGPU] outline pass failed repeatedly; disabled until the renderer changes", error);
    else console.error("[WebGPU] outline pass failed; retrying shortly", error);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }
}

/** Display-space outline add, after the corner gizmo blit and before overlay helpers. */
export function compositeWebGPUOutline(renderer: AnyRenderer) {
  gpu?.composite(renderer);
}

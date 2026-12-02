import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DepthTexture,
  DoubleSide,
  FloatType,
  Group,
  HalfFloatType,
  InstancedMesh,
  Matrix4,
  NearestFilter,
  NoBlending,
  NormalBlending,
  Mesh,
  NoToneMapping,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  type Texture,
  Vector3,
  Vector2,
  type Camera,
  type Material,
  type Object3D,
  type SkinnedMesh,
} from "three";
import {
  Fn,
  abs,
  agxToneMapping,
  clamp,
  Discard,
  float,
  max,
  min,
  orthographicDepthToViewZ,
  perspectiveDepthToViewZ,
  positionView,
  screenUV,
  select,
  sRGBTransferOETF,
  smoothstep,
  texture,
  toneMappingExposure,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { NodeMaterial, QuadMesh } from "three/webgpu";
import {
  OUTLINE_ADD_CLAMP,
  OUTLINE_AA_PX,
  OUTLINE_CORE_ADD_CLAMP,
  OUTLINE_SEARCH_PX,
} from "@/viewport/selection/outlineStyle";
import { registeredOutlines } from "@/viewport/selection/SelectionOutline";
import { withoutOverlayLayer } from "@/viewport/overlayLayer";

/** 마스크 프리컴파일용으로 씬에서 모으는 정점 속성 레이아웃 종류의 상한. 이상한 씬에서 스탠드인이 끝없이 늘지 않게 한다. */
const WARM_SIGNATURE_LIMIT = 64;

type AnyRenderer = {
  getRenderTarget(): unknown;
  setRenderTarget(target: unknown): void;
  getDrawingBufferSize(v: Vector2): Vector2;
  getPixelRatio(): number;
  samples?: number;
  toneMapping: number;
  autoClear: boolean;
  getClearColor(c: Color): Color;
  getClearAlpha(): number;
  setClearColor(c: Color | number, a?: number): void;
  clear(): void;
  render(scene: Scene, camera: Camera): void;
  _renderScene?(scene: object, camera: Camera, useFrameBufferTarget?: boolean): unknown;
};

type Compiler = AnyRenderer & {
  compileAsync?: (scene: Object3D, camera: Camera, targetScene?: Object3D | null) => Promise<unknown>;
};

/**
 * WebGPU / TSL silhouette: render the scene to a color+depth target, draw a depth-tested
 * visible-only mask of the selection, then composite a thin white core with sky-blue side lines.
 *
 * WebGPU caches node builds / pipelines per render context (target format, samples, depth), so the
 * scene drawn into `sceneRT` needs its own pipelines, separate from the canvas ones. `warm()` pre-builds the
 * outline's own pipelines (mask stand-ins into maskRT, composites into accumRTs and the canvas); the scene's
 * sceneRT pipelines are built on the first selected frame (see the note above `maskWarmScene`).
 */
export function createWebGPUOutline(opts: {
  DEPTH_BIAS: number;
  bindCssWidths: (core: { value: number }, side: { value: number }, dpr: number) => void;
}) {
  const clearColor = new Color();
  const drawing = new Vector2(1, 1);
  let width = 0;
  let height = 0;
  let allocatedWidth = 0;
  let allocatedHeight = 0;

  let sceneRT = new RenderTarget(1, 1, { type: HalfFloatType, samples: 0 });
  sceneRT.depthTexture = new DepthTexture(1, 1, FloatType);
  sceneRT.texture.name = "SilhouetteOutline.scene";
  sceneRT.depthTexture.minFilter = NearestFilter;
  sceneRT.depthTexture.magFilter = NearestFilter;
  sceneRT.depthTexture.generateMipmaps = false;
  const maskRT = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  maskRT.texture.name = "SilhouetteOutline.mask";
  // WebGL 마스크와 같이 최근접 샘플: 선형 필터는 실루엣이 블록처럼 번지고 가장자리가 어긋난다.
  maskRT.texture.minFilter = NearestFilter;
  maskRT.texture.magFilter = NearestFilter;
  maskRT.texture.generateMipmaps = false;
  /** Ping-pong pair for glow / core add buffers (separate so the display pass can clamp them differently). */
  function makeAccum(name: string) {
    const target = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    target.texture.name = name;
    target.texture.minFilter = NearestFilter;
    target.texture.magFilter = NearestFilter;
    target.texture.generateMipmaps = false;
    return target;
  }
  const glowAccumRTs = [0, 1].map((index) => makeAccum(`SilhouetteOutline.glow${index}`));
  const coreAccumRTs = [0, 1].map((index) => makeAccum(`SilhouetteOutline.core${index}`));
  const accumRTs = [...glowAccumRTs, ...coreAccumRTs];

  const depthTex = texture(sceneRT.depthTexture);
  const maskTex = texture(maskRT.texture);
  const sceneColorTex = texture(sceneRT.texture);
  const displayGlowTex = texture(glowAccumRTs[0].texture);
  const displayCoreTex = texture(coreAccumRTs[0].texture);
  let lastGlowTexture: Texture = glowAccumRTs[0].texture;
  let lastCoreTexture: Texture = coreAccumRTs[0].texture;
  let outlinePending = false;
  const near = uniform(0.1);
  const far = uniform(1000);
  const isPerspective = uniform(1);
  const coreWidth = uniform(1);
  const sideWidth = uniform(1);
  const glowColor = uniform(new Vector3());
  const coreColor = uniform(new Vector3());
  const texelSize = uniform(new Vector2(1, 1));

  const maskMaterial = new NodeMaterial();
  maskMaterial.name = "SilhouetteOutline.mask";
  maskMaterial.colorNode = Fn(() => {
    const depth = depthTex.sample(screenUV).r;
    const sceneViewZ = select(
      isPerspective.greaterThan(0.5),
      perspectiveDepthToViewZ(depth, near, far),
      orthographicDepthToViewZ(depth, near, far),
    );
    const viewZ = positionView.z;
    const eps = max(float(1e-4), abs(viewZ).mul(opts.DEPTH_BIAS));
    // Occluded fragments must discard, not write 0. The mask pass has depthTest
    // off, so a later farther face of the same object (e.g. a rack shelf behind
    // another) would otherwise overwrite a visible 1 and punch a hole. Those
    // holes become inner core/glow lines, worse when the camera is far and many
    // faces share a pixel. WebGL already discards here.
    Discard(viewZ.lessThan(sceneViewZ.sub(eps)));
    // r = coverage, g = view Z (for depth-crease strokes inside the selection).
    return vec4(1, viewZ, 0, 1);
  })();
  maskMaterial.depthTest = false;
  maskMaterial.depthWrite = false;
  maskMaterial.toneMapped = false;
  maskMaterial.fog = false;
  maskMaterial.side = DoubleSide;
  maskMaterial.blending = NoBlending;

  /** Signed distance (px) to the outer mask edge or an internal depth crease. Negative inside. */
  const edgeDistance = (uvNode: ReturnType<typeof uv>) => {
    const self = maskTex.sample(clamp(uvNode, 0, 1));
    const inside = self.r.greaterThan(0.5);
    const z0 = self.g;
    const thresh = max(float(0.03), abs(z0).mul(0.003));
    const dist = float(OUTLINE_SEARCH_PX).toVar();
    const maxDist = float(OUTLINE_SEARCH_PX);
    for (let d = 0; d < 12; d++) {
      const a = (Math.PI * 2 * (d + 0.5)) / 12;
      const dir = vec2(Math.cos(a), Math.sin(a));
      const zPrev = z0.toVar();
      const zPrev2 = z0.toVar();
      for (let s = 1; s <= OUTLINE_SEARCH_PX; s++) {
        const probe = maskTex.sample(clamp(uvNode.add(dir.mul(s).mul(texelSize)), 0, 1));
        const cover = probe.r.greaterThan(0.5);
        const leave = inside.select(cover.select(maxDist, float(s - 0.5)), cover.select(float(s - 0.5), maxDist));
        const second = abs(zPrev2.add(probe.g).sub(zPrev.mul(2)));
        const crease = inside.select(cover.select(second.greaterThan(thresh).select(float(s - 1), maxDist), maxDist), maxDist);
        const hit = s >= 2 ? min(leave, crease) : leave;
        dist.assign(min(dist, hit));
        zPrev2.assign(zPrev);
        zPrev.assign(probe.g);
      }
    }
    return inside.select(dist.negate(), dist);
  };

  /**
   * Outline-only accumulation of one contribution (side or core). Two targets let the display
   * pass soft-clamp them differently, matching WebGL.
   */
  function createOutlineAccum(source: Texture | null, name: string, kind: "side" | "core") {
    const prevTex = source ? texture(source) : null;
    const material = new NodeMaterial();
    material.name = name;
    material.fragmentNode = Fn(() => {
      const uvNode = uv();
      const sd = abs(edgeDistance(uvNode));
      const aa = float(OUTLINE_AA_PX);
      const halfCore = coreWidth.mul(0.5);
      const outer = halfCore.add(sideWidth);
      const core = float(1).sub(smoothstep(halfCore.sub(aa.mul(0.5)), halfCore.add(aa.mul(0.5)), sd));
      const band = float(1).sub(smoothstep(outer.sub(aa.mul(0.5)), outer.add(aa.mul(0.5)), sd));
      let add;
      let coverage;
      if (kind === "side") {
        const side = max(band.sub(core), 0);
        add = vec3(glowColor).mul(side);
        coverage = side;
      } else {
        add = vec3(coreColor).mul(core);
        coverage = core;
      }
      if (prevTex) {
        const prev = prevTex.sample(uvNode);
        return vec4(add.add(prev.rgb), max(coverage, prev.a));
      }
      return vec4(add, coverage);
    })();
    material.depthTest = false;
    material.depthWrite = false;
    material.toneMapped = false;
    material.fog = false;
    material.blending = NoBlending;
    return material;
  }

  const glowFromClear = createOutlineAccum(null, "SilhouetteOutline.glow", "side");
  const glowFromAccum = glowAccumRTs.map((target, index) => createOutlineAccum(target.texture, `SilhouetteOutline.glow.from${index}`, "side"));
  const coreFromClear = createOutlineAccum(null, "SilhouetteOutline.core", "core");
  const coreFromAccum = coreAccumRTs.map((target, index) => createOutlineAccum(target.texture, `SilhouetteOutline.core.from${index}`, "core"));
  const outlineFromClear = glowFromClear;
  const outlineFromAccum = [...glowFromAccum, coreFromClear, ...coreFromAccum];

  const presentMaterial = new NodeMaterial();
  presentMaterial.name = "SilhouetteOutline.present";
  presentMaterial.fragmentNode = Fn(() => sceneColorTex.sample(uv()))();
  presentMaterial.depthTest = false;
  presentMaterial.depthWrite = false;
  presentMaterial.toneMapped = false;
  presentMaterial.fog = false;
  presentMaterial.blending = NoBlending;

  const displayMaterial = new NodeMaterial();
  displayMaterial.name = "SilhouetteOutline.display";
  displayMaterial.fragmentNode = Fn(() => {
    const uvNode = uv();
    const sceneColor = sceneColorTex.sample(uvNode);
    const glowSample = displayGlowTex.sample(uvNode);
    const coreSample = displayCoreTex.sample(uvNode);
    const mapped = agxToneMapping(sceneColor.rgb, toneMappingExposure) as unknown as typeof sceneColor.rgb;
    const withGlow = mapped.add(glowSample.rgb.mul(float(1).sub(mapped.mul(float(OUTLINE_ADD_CLAMP)))));
    const result = withGlow.add(coreSample.rgb.mul(float(1).sub(withGlow.mul(float(OUTLINE_CORE_ADD_CLAMP)))));
    const encoded = sRGBTransferOETF(result) as unknown as typeof mapped;
    return vec4(encoded, clamp(max(glowSample.a, coreSample.a).mul(20), 0, 1));
  })();
  displayMaterial.depthTest = false;
  displayMaterial.depthWrite = false;
  displayMaterial.toneMapped = false;
  displayMaterial.fog = false;
  displayMaterial.transparent = true;
  displayMaterial.blending = NormalBlending;

  const compositeMaterials = [outlineFromClear, ...outlineFromAccum, presentMaterial, displayMaterial];

  const quad = new QuadMesh(presentMaterial);

  /**
   * sceneRT must stay at samples=0. Matching the canvas MSAA count made the resolved depth disagree
   * with the non-MSAA mask pass, so every shelf/beam inside the silhouette became a false edge
   * (streaky lines, faint overlays). WebGL's outline depth is similarly single-sampled.
   */
  function setSize(nextWidth: number, nextHeight: number) {
    if (nextWidth === width && nextHeight === height) return;
    width = nextWidth;
    height = nextHeight;
    sceneRT.setSize(width, height);
    maskRT.setSize(width, height);
    for (const target of accumRTs) target.setSize(width, height);
  }

  /** Create the GPU textures of all three targets now (a clear allocates them), not on the first selected frame. */
  function allocate(renderer: AnyRenderer) {
    if (allocatedWidth === width && allocatedHeight === height) return;
    const previous = renderer.getRenderTarget();
    renderer.getClearColor(clearColor);
    const previousAlpha = renderer.getClearAlpha();
    try {
      renderer.setClearColor(0x000000, 0);
      for (const target of [sceneRT, maskRT, ...accumRTs]) {
        renderer.setRenderTarget(target);
        renderer.clear();
      }
      allocatedWidth = width;
      allocatedHeight = height;
    } finally {
      renderer.setClearColor(clearColor, previousAlpha);
      renderer.setRenderTarget(previous);
    }
  }

  /**
   * compileAsync for `target`. The render context is taken synchronously at the start of compileAsync
   * (the renderer is already initialised), so the previous target is restored before any frame runs.
   */
  function compileFor(renderer: Compiler, target: RenderTarget | null, scene: Object3D, camera: Camera) {
    if (!renderer.compileAsync) return Promise.resolve();
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try {
      return renderer.compileAsync(scene, camera);
    } finally {
      renderer.setRenderTarget(previous);
    }
  }

  // The real scene is deliberately NOT pre-compiled into sceneRT. compileAsync against an offscreen target
  // (and the shadow passes it pulls in) built pipelines with an undefined depth-stencil format; three caches
  // a failed pipeline on the render object and silently skips that draw from then on, so the selected frame
  // drew nothing new into sceneRT and the canvas showed a stale image until deselection. The first selected
  // frame builds those pipelines synchronously instead (a one-off hitch, but correct).

  /** Mask stand-ins (plain / skinned / morph + the scene's vertex layouts), compiled against the mask target. */
  const maskWarmScene = new Scene();
  maskWarmScene.name = "SilhouetteOutline.warmMask";
  const signatureGroup = new Group();
  signatureGroup.name = "SilhouetteOutline.warmSignatures";
  maskWarmScene.add(signatureGroup);
  const signatures = new Set<string>();

  /**
   * One tiny stand-in per distinct vertex layout in the scene (attribute names / item size / normalized /
   * index: the parts of three's geometry cache key), so selection proxies hit a cached mask build.
   */
  function addSignatures(scene: Object3D) {
    scene.traverse((node) => {
      if (signatures.size >= WARM_SIGNATURE_LIMIT) return;
      const mesh = node as Mesh;
      if (!mesh.isMesh || (mesh as SkinnedMesh).isSkinnedMesh) return;
      const geometry = mesh.geometry as BufferGeometry & { isInstancedBufferGeometry?: boolean };
      if (!geometry || geometry.isInstancedBufferGeometry || Object.keys(geometry.morphAttributes).length) return;
      const names = Object.keys(geometry.attributes).sort();
      let key = geometry.index ? "i;" : ";";
      for (const name of names) {
        const attribute = geometry.attributes[name] as BufferAttribute & { isInterleavedBufferAttribute?: boolean };
        if (attribute.isInterleavedBufferAttribute) return;
        key += name + ":" + attribute.itemSize + ":" + (attribute.normalized ? 1 : 0) + ";";
      }
      if (signatures.has(key)) return;
      signatures.add(key);
      const standIn = new BufferGeometry();
      for (const name of names) {
        const attribute = geometry.attributes[name] as BufferAttribute;
        const ArrayType = attribute.array.constructor as new (length: number) => typeof attribute.array;
        standIn.setAttribute(name, new BufferAttribute(new ArrayType(3 * attribute.itemSize), attribute.itemSize, attribute.normalized));
      }
      if (geometry.index) standIn.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2]), 1));
      const warmMesh = new Mesh(standIn, maskMaterial);
      warmMesh.frustumCulled = false;
      signatureGroup.add(warmMesh);
      const warmInstanced = new InstancedMesh(standIn, maskMaterial, 1);
      warmInstanced.frustumCulled = false;
      warmInstanced.setMatrixAt(0, new Matrix4());
      signatureGroup.add(warmInstanced);
    });
  }

  return {
    materials(): Material[] {
      return [maskMaterial, ...compositeMaterials];
    },
    /**
     * Build every pipeline the selected frame needs and allocate the targets. `root`: mask stand-ins for
     * the skinned / morph variants (startup only). `scene`: source of the vertex layouts for mask stand-ins.
     */
    async warm(renderer: AnyRenderer, camera: Camera, root: Object3D | null, scene: Object3D | null) {
      renderer.getDrawingBufferSize(drawing);
      setSize(Math.max(1, Math.floor(drawing.x)), Math.max(1, Math.floor(drawing.y)));
      allocate(renderer);
      const compiler = renderer as Compiler;
      if (!compiler.compileAsync) return;
      if (root) {
        root.traverse((node) => {
          const mesh = node as { isMesh?: boolean; material?: unknown };
          if (mesh.isMesh) mesh.material = maskMaterial;
        });
        if (root.parent !== maskWarmScene) maskWarmScene.add(root);
      }
      if (scene) addSignatures(scene);
      const jobs: Promise<unknown>[] = [compileFor(compiler, maskRT, maskWarmScene, camera)];
      // Accumulators go into an offscreen target; present goes to the canvas (AgX blit); display is
      // compiled to the canvas context as well (the live path uses _renderScene(..., false)).
      const previousMaterial = quad.material;
      try {
        for (const material of [outlineFromClear, ...outlineFromAccum]) {
          quad.material = material;
          jobs.push(compileFor(compiler, accumRTs[0], quad, quad.camera));
        }
        quad.material = presentMaterial;
        jobs.push(compileFor(compiler, null, quad, quad.camera));
        quad.material = displayMaterial;
        jobs.push(compileFor(compiler, null, quad, quad.camera));
      } finally {
        quad.material = previousMaterial;
      }
      await Promise.all(jobs);
    },
    render(renderer: AnyRenderer, scene: Scene, camera: Camera) {
      outlinePending = false;
      renderer.getDrawingBufferSize(drawing);
      setSize(Math.max(1, Math.floor(drawing.x)), Math.max(1, Math.floor(drawing.y)));

      const previousTarget = renderer.getRenderTarget();
      const previousToneMapping = renderer.toneMapping;
      const previousAutoClear = renderer.autoClear;
      renderer.getClearColor(clearColor);
      const previousAlpha = renderer.getClearAlpha();

      // Link marks/paths stay off this target: it is later AgX-tonemapped as a whole, which would
      // mute their toneMapped={false} colours. WebGPUFrame draws them last (overlayCompositeWebGPU).
      renderer.setRenderTarget(sceneRT);
      renderer.autoClear = true;
      withoutOverlayLayer(camera, () => renderer.render(scene, camera));

      const list = registeredOutlines().filter((outline) => outline.active);
      renderer.toneMapping = NoToneMapping;
      const frustum = camera as Camera & { near: number; far: number };
      near.value = frustum.near;
      far.value = frustum.far;
      isPerspective.value = (camera as PerspectiveCamera).isPerspectiveCamera ? 1 : 0;
      opts.bindCssWidths(coreWidth, sideWidth, renderer.getPixelRatio());
      texelSize.value.set(1 / width, 1 / height);

      try {
      for (let i = 0; i < list.length; i++) {
        const outline = list[i];
        outline.prepareMask();
        outline.applyMaskMaterial(maskMaterial);
        renderer.setRenderTarget(maskRT);
        renderer.setClearColor(0x000000, 0);
        renderer.autoClear = true;
        renderer.render(outline.maskScene, camera);

        glowColor.value.set(outline.glow.r, outline.glow.g, outline.glow.b);
        coreColor.value.set(outline.core.r, outline.core.g, outline.core.b);
        lastGlowTexture = glowAccumRTs[i % 2].texture;
        lastCoreTexture = coreAccumRTs[i % 2].texture;
        renderer.autoClear = true;
        renderer.toneMapping = NoToneMapping;
        renderer.setRenderTarget(glowAccumRTs[i % 2]);
        quad.material = i === 0 ? glowFromClear : glowFromAccum[(i - 1) % 2];
        quad.render(renderer as never);
        renderer.setRenderTarget(coreAccumRTs[i % 2]);
        quad.material = i === 0 ? coreFromClear : coreFromAccum[(i - 1) % 2];
        quad.render(renderer as never);
      }

      // Scene only, through the output framebuffer (AgX + sRGB). Outline is added later in display space
      // so AgX does not mute it, and so the corner gizmo blit (which recopies this framebuffer) stays in sync.
      renderer.setRenderTarget(previousTarget);
      renderer.autoClear = true;
      renderer.toneMapping = previousToneMapping;
      quad.material = presentMaterial;
      quad.render(renderer as never);
      outlinePending = list.length > 0;
      } finally {
        // Always hand the renderer back as found: a throw mid-pass would otherwise leave an offscreen
        // target bound and every later frame would draw off-screen (frozen canvas).
        renderer.setClearColor(clearColor, previousAlpha);
        renderer.autoClear = previousAutoClear;
        renderer.toneMapping = previousToneMapping;
        if (renderer.getRenderTarget() !== previousTarget) renderer.setRenderTarget(previousTarget);
      }
    },
    /**
     * Add the outline on the canvas in display space (after the corner gizmo blit, before overlay helpers).
     * `_renderScene(..., false)` skips a second AgX/sRGB blit so the gizmo is not overwritten and the line
     * is not muted. Coverage is used as alpha so interior pixels (and the gizmo) stay as they are.
     */
    composite(renderer: AnyRenderer) {
      if (!outlinePending || !renderer._renderScene) {
        outlinePending = false;
        return;
      }
      outlinePending = false;
      const previousTarget = renderer.getRenderTarget();
      const previousAutoClear = renderer.autoClear;
      const previousToneMapping = renderer.toneMapping;
      try {
        displayGlowTex.value = lastGlowTexture;
        displayCoreTex.value = lastCoreTexture;
        renderer.setRenderTarget(null);
        renderer.autoClear = false;
        quad.material = displayMaterial;
        renderer._renderScene(quad, quad.camera, false);
      } finally {
        renderer.autoClear = previousAutoClear;
        renderer.toneMapping = previousToneMapping;
        if (renderer.getRenderTarget() !== previousTarget) renderer.setRenderTarget(previousTarget);
      }
    },
  };
}

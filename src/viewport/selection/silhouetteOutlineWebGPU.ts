import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DepthTexture,
  DoubleSide,
  FloatType,
  Group,
  HalfFloatType,
  NoBlending,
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
  clamp,
  float,
  max,
  orthographicDepthToViewZ,
  perspectiveDepthToViewZ,
  positionView,
  screenUV,
  select,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { NodeMaterial, QuadMesh, type Node } from "three/webgpu";
import {
  OUTLINE_GLOW_OPACITY,
  registeredOutlines,
} from "@/viewport/selection/SelectionOutline";
import { withoutOverlayLayer } from "@/viewport/overlayLayer";

/** 마스크 프리컴파일용으로 씬에서 모으는 정점 속성 레이아웃 종류의 상한. 이상한 씬에서 스탠드인이 끝없이 늘지 않게 한다. */
const WARM_SIGNATURE_LIMIT = 64;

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

type Compiler = AnyRenderer & {
  compileAsync?: (scene: Object3D, camera: Camera, targetScene?: Object3D | null) => Promise<unknown>;
};

/**
 * WebGPU / TSL silhouette: render the scene to a color+depth target, draw a depth-tested
 * visible-only mask of the selection, then composite a neon core + soft outer glow.
 *
 * WebGPU caches node builds / pipelines per render context (target format, samples, depth), so the
 * scene drawn into `sceneRT` needs its own pipelines, separate from the canvas ones. `warm()` pre-builds the
 * outline's own pipelines (mask stand-ins into maskRT, composites into accumRTs and the canvas); the scene's
 * sceneRT pipelines are built on the first selected frame (see the note above `maskWarmScene`).
 */
export function createWebGPUOutline(opts: {
  DEPTH_BIAS: number;
  bindCssWidths: (core: { value: number }, glow: { value: number }, dpr: number) => void;
}) {
  const clearColor = new Color();
  const drawing = new Vector2(1, 1);
  let width = 0;
  let height = 0;
  let allocatedWidth = 0;
  let allocatedHeight = 0;

  const sceneRT = new RenderTarget(1, 1, { type: HalfFloatType });
  sceneRT.depthTexture = new DepthTexture(1, 1, FloatType);
  sceneRT.texture.name = "SilhouetteOutline.scene";
  const maskRT = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  maskRT.texture.name = "SilhouetteOutline.mask";
  /** Ping-pong pair: outline i (not the last) composites into accumRTs[i % 2], outline i+1 reads it. */
  const accumRTs = [0, 1].map((index) => {
    const target = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    target.texture.name = `SilhouetteOutline.accum${index}`;
    return target;
  });

  const depthTex = texture(sceneRT.depthTexture);
  const maskTex = texture(maskRT.texture);
  const near = uniform(0.1);
  const far = uniform(1000);
  const isPerspective = uniform(1);
  const coreWidth = uniform(1);
  const glowWidth = uniform(1);
  const glowOpacity = uniform(OUTLINE_GLOW_OPACITY);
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
    const visible = viewZ.greaterThanEqual(sceneViewZ.sub(eps)).select(1, 0);
    return vec4(visible, visible, visible, 1);
  })();
  maskMaterial.depthTest = false;
  maskMaterial.depthWrite = false;
  maskMaterial.toneMapped = false;
  maskMaterial.fog = false;
  maskMaterial.side = DoubleSide;
  maskMaterial.blending = NoBlending;

  /** Smooth halo: weighted disc average of the mask (centre-weighted falloff), ~0.5 at a straight edge. */
  const halo = (uvNode: ReturnType<typeof uv>, radius: Node<"float">, sharp: number) => {
    const acc = float(0).toVar();
    let total = 0;
    for (let r = 1; r <= 4; r++) {
      const t = r / 4,
        w = Math.exp(-t * t * sharp),
        stagger = (r % 2) * 0.5;
      for (let d = 0; d < 12; d++) {
        const a = (Math.PI * 2 * (d + stagger)) / 12;
        const off = vec2(Math.cos(a), Math.sin(a)).mul(radius.mul(t)).mul(texelSize);
        acc.assign(acc.add(maskTex.sample(uvNode.add(off)).r.mul(w)));
        total += w;
      }
    }
    return acc.div(total);
  };

  /**
   * One composite material per source texture, each with its own fixed texture node. Re-pointing a single
   * shared texture node between draws (sceneRT for the first outline, the accumulation target for the next)
   * left the canvas composite sampling a stale texture whenever two outlines were active (selection + linked
   * partners): the 3D view froze while selected and only the overlays drawn on top kept changing.
   */
  function createComposite(source: Texture, name: string) {
  const sceneTex = texture(source);
  const compositeMaterial = new NodeMaterial();
  compositeMaterial.name = name;
  compositeMaterial.fragmentNode = Fn(() => {
    const uvNode = uv();
    const sceneColor = sceneTex.sample(uvNode);
    const body = maskTex.sample(uvNode).r;
    const glow = smoothstep(0, 1, clamp(halo(uvNode, glowWidth, 2.5).mul(2.2), 0, 1)).mul(float(1).sub(body));
    // Core line from smooth disc coverage instead of a binary dilation: anti-aliased edge, no stair-steps.
    const core = smoothstep(0, 0.3, halo(uvNode, coreWidth.mul(1.4), 0.4)).mul(float(1).sub(body));
    const add = vec3(glowColor)
      .mul(glow)
      .mul(glowOpacity)
      .add(vec3(coreColor).mul(core));
    // Keep outline coverage in the alpha so the glow stays visible over grid gaps (scene.a == 0).
    const coverage = max(glow, core);
    return vec4(sceneColor.rgb.add(add), max(sceneColor.a, coverage));
  })();
  compositeMaterial.depthTest = false;
  compositeMaterial.depthWrite = false;
  compositeMaterial.toneMapped = false;
  compositeMaterial.fog = false;
  compositeMaterial.blending = NoBlending;
  return compositeMaterial;
  }

  const compositeFromScene = createComposite(sceneRT.texture, "SilhouetteOutline.composite");
  const compositeFromAccum = accumRTs.map((target, index) => createComposite(target.texture, `SilhouetteOutline.composite.accum${index}`));
  const compositeMaterials = [compositeFromScene, ...compositeFromAccum];

  const quad = new QuadMesh(compositeFromScene);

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
      // Composites: into an accumulation target (several outlines at once; same context as maskRT) and onto
      // the canvas with the renderer's own tone mapping, as render() does for the last outline.
      const previousMaterial = quad.material;
      try {
        for (const material of compositeMaterials) {
          quad.material = material;
          jobs.push(compileFor(compiler, accumRTs[0], quad, quad.camera));
          jobs.push(compileFor(compiler, null, quad, quad.camera));
        }
      } finally {
        quad.material = previousMaterial;
      }
      await Promise.all(jobs);
    },
    render(renderer: AnyRenderer, scene: Scene, camera: Camera) {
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
      opts.bindCssWidths(coreWidth, glowWidth, renderer.getPixelRatio());
      texelSize.value.set(1 / width, 1 / height);
      glowOpacity.value = OUTLINE_GLOW_OPACITY;

      let source = compositeFromScene;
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
        const last = i === list.length - 1;
        renderer.setRenderTarget(last ? previousTarget : accumRTs[i % 2]);
        renderer.autoClear = true;
        // The canvas composite must use the renderer's tone mapping so it goes through the same output
        // framebuffer as every later canvas pass. With NoToneMapping it was written straight to the canvas,
        // and the next pass (view-cube gizmo, autoClear off) loaded the output framebuffer, which still held the
        // last frame before selection, and copied it over the canvas: frozen 3D view + ghosted gizmo copies.
        renderer.toneMapping = last ? previousToneMapping : NoToneMapping;
        quad.material = source;
        quad.render(renderer as never);
        source = compositeFromAccum[i % 2];
      }
      } finally {
        // Always hand the renderer back as found: a throw mid-pass would otherwise leave an offscreen
        // target bound and every later frame would draw off-screen (frozen canvas).
        renderer.setClearColor(clearColor, previousAlpha);
        renderer.autoClear = previousAutoClear;
        renderer.toneMapping = previousToneMapping;
        if (renderer.getRenderTarget() !== previousTarget) renderer.setRenderTarget(previousTarget);
      }
    },
  };
}

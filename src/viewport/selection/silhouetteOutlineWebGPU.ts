import {
  Color,
  DepthTexture,
  DoubleSide,
  FloatType,
  HalfFloatType,
  NoBlending,
  Mesh,
  NoToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
  Vector3,
  Vector2,
  type Camera,
  type Material,
  type Object3D,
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

/**
 * WebGPU / TSL silhouette: render the scene to a color+depth target, draw a depth-tested
 * visible-only mask of the selection, then composite a neon core + soft outer glow.
 */
export function createWebGPUOutline(opts: {
  DEPTH_BIAS: number;
  bindCssWidths: (core: { value: number }, glow: { value: number }, dpr: number) => void;
}) {
  const clearColor = new Color();
  const drawing = new Vector2(1, 1);
  let width = 0;
  let height = 0;

  const sceneRT = new RenderTarget(1, 1, { type: HalfFloatType });
  sceneRT.depthTexture = new DepthTexture(1, 1, FloatType);
  sceneRT.texture.name = "SilhouetteOutline.scene";
  const maskRT = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  maskRT.texture.name = "SilhouetteOutline.mask";
  const accumRT = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  accumRT.texture.name = "SilhouetteOutline.accum";

  const depthTex = texture(sceneRT.depthTexture);
  const maskTex = texture(maskRT.texture);
  const sceneTex = texture(sceneRT.texture);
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

  const compositeMaterial = new NodeMaterial();
  compositeMaterial.name = "SilhouetteOutline.composite";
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
    return vec4(sceneColor.rgb.add(add), sceneColor.a);
  })();
  compositeMaterial.depthTest = false;
  compositeMaterial.depthWrite = false;
  compositeMaterial.toneMapped = false;
  compositeMaterial.fog = false;
  compositeMaterial.blending = NoBlending;

  const quad = new QuadMesh(compositeMaterial);

  function setSize(nextWidth: number, nextHeight: number) {
    if (nextWidth === width && nextHeight === height) return;
    width = nextWidth;
    height = nextHeight;
    sceneRT.setSize(width, height);
    maskRT.setSize(width, height);
    accumRT.setSize(width, height);
  }

  let warmupScene: Scene | null = null;

  return {
    materials(): Material[] {
      return [maskMaterial, compositeMaterial];
    },
    async warm(renderer: AnyRenderer, camera: Camera, root: Object3D) {
      renderer.getDrawingBufferSize(drawing);
      setSize(Math.max(1, Math.floor(drawing.x)), Math.max(1, Math.floor(drawing.y)));
      const compileAsync = (renderer as AnyRenderer & {
        compileAsync?: (scene: Scene, camera: Camera) => Promise<unknown>;
      }).compileAsync;
      if (!compileAsync) return;
      root.traverse((node) => {
        const mesh = node as { isMesh?: boolean; material?: unknown };
        if (mesh.isMesh) mesh.material = maskMaterial;
      });
      warmupScene ??= new Scene();
      if (root.parent !== warmupScene) warmupScene.add(root);
      if (!warmupScene.getObjectByName("SilhouetteOutline.warmupComposite")) {
        const overlay = new Mesh(new PlaneGeometry(2, 2), compositeMaterial);
        overlay.name = "SilhouetteOutline.warmupComposite";
        warmupScene.add(overlay);
      }
      await compileAsync.call(renderer, warmupScene, camera);
    },
    render(renderer: AnyRenderer, scene: Scene, camera: Camera) {
      renderer.getDrawingBufferSize(drawing);
      setSize(Math.max(1, Math.floor(drawing.x)), Math.max(1, Math.floor(drawing.y)));

      const previousTarget = renderer.getRenderTarget();
      const previousToneMapping = renderer.toneMapping;
      const previousAutoClear = renderer.autoClear;
      renderer.getClearColor(clearColor);
      const previousAlpha = renderer.getClearAlpha();

      renderer.setRenderTarget(sceneRT);
      renderer.autoClear = true;
      renderer.render(scene, camera);

      const list = registeredOutlines().filter((outline) => outline.active);
      renderer.toneMapping = NoToneMapping;
      const frustum = camera as Camera & { near: number; far: number };
      near.value = frustum.near;
      far.value = frustum.far;
      isPerspective.value = (camera as PerspectiveCamera).isPerspectiveCamera ? 1 : 0;
      opts.bindCssWidths(coreWidth, glowWidth, renderer.getPixelRatio());
      texelSize.value.set(1 / width, 1 / height);
      glowOpacity.value = OUTLINE_GLOW_OPACITY;

      let src = sceneRT.texture;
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
        sceneTex.value = src;
        maskTex.value = maskRT.texture;

        renderer.setRenderTarget(i === list.length - 1 ? previousTarget : accumRT);
        renderer.autoClear = true;
        quad.material = compositeMaterial;
        quad.render(renderer as never);
        src = accumRT.texture;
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

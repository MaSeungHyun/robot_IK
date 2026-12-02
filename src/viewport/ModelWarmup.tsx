import { useThree } from "@react-three/fiber";
import { usePostWarmup } from "@/viewport/postWarmupState";
import { Suspense, useEffect } from "react";
import PropWarmup from "@/viewport/props/PropWarmup";
import { propsWarmed } from "@/viewport/props/propWarmupState";
import { warmFactoryPrograms } from "@/viewport/environment/factoryWarmup";
import { Group, HalfFloatType, InstancedMesh, Material, Mesh, PlaneGeometry, WebGLRenderTarget, type Object3D, type Texture, type WebGLRenderer } from "three";
import { conveyorTemplate } from "@/models/Conveyor/conveyorTemplate";
import { log } from "@/stores/useLogStore";
import { useModelStore } from "@/stores/useModelStore";
import { useWarmupStore } from "@/stores/useWarmupStore";
import { isWebGPURenderer } from "@/viewport/renderer/createRenderer";
import { instancedDepthMaterial, usesSharedDepth } from "@/viewport/instancing/SceneInstances";
import { buildConveyorGhost, buildModelGhost, type GhostModelKind } from "@/viewport/editor/ghostModels";
import { useModelsSettled } from "@/stores/useModelStore";
import { MODEL, MODEL_URLS } from "@/viewport/models/modelUrls";
import type { ConveyorTurn } from "@/types/layout";
import { dockWarmupModel } from "@/models/Dock/dockMaterials";
import { preloadKitMaterials, type KitMaterials } from "@/models/Room/kit/kitMaterials";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { compileInBatches, initTexturesInBatches, nextFrame, whenIdle } from "@/lib/three/compileInBatches";
import { sanitizeObjectForWebGPU } from "@/lib/three/sanitizeGeometry";
import { isRendererLive, trackGpuJob } from "@/lib/three/rendererLifecycle";
import { warmOutlinePrograms } from "@/viewport/selection/SilhouetteOutlinePass";

const TURNS: ConveyorTurn[] = ["straight", "left", "right"];
/** 시작 워밍업이 idle 을 기다리는 최대 시간 (ms). 숨은 창에서 로딩 중이라 길게 기다릴 이유가 없다 */
const STARTUP_IDLE_TIMEOUT_MS = 100;
const GHOSTS: Exclude<GhostModelKind, "rail" | "transfer">[] = ["robot", "pallet", "amr", "scanner", "rack", "forklift"];
/**
 * Ghost previews built at warm-up are kept alive (never disposed) so their compiled shader
 * programs stay cached; placement ghosts created later reuse them and show on the first drag.
 */
const keepAlive: Object3D[] = [];
/** Post-processing materials from the startup warm-up, never disposed (keeps their programs cached). */
const keptPostMaterials: Material[] = [];
/** 워밍업이 끝까지 완료됐는지. 렌더러 교체로 중간에 끊긴 경우 false 로 남아, 새 렌더러가 처음부터 다시 워밍업한다 */
let warmed = false;
/** 워밍업을 이미 시작한 렌더러 (StrictMode 의 이중 effect 실행을 막는다) */
const attempted = new WeakSet<object>();

/**
 * Compiles the shader programs of every loaded equipment material (plain, instanced and
 * translucent ghost variants, with this scene's lights) and uploads their textures once at
 * startup. Failed models are skipped. Marks the app ready. Renders nothing.
 */
export default function ModelWarmup() {
  const settled = useModelsSettled();
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const get = useThree((state) => state.get);
  useEffect(() => {
    if (!settled || warmed || attempted.has(gl)) return;
    attempted.add(gl);
    // 렌더러 WebGL <-> WebGPU 전환으로 Canvas 가 새로 만들어지면 이 렌더러는 해제된다: 단계마다 확인해 멈춘다.
    const live = () => isRendererLive(get, gl);
    const { setReady: ready, setPhase } = useWarmupStore.getState();
    setPhase("shaders");
    // Started after the first frames are on screen (idle), then compiled in frame-budget slices.
    void whenIdle(STARTUP_IDLE_TIMEOUT_MS).then(() => { if (live()) warmUp(ready, setPhase); });
    function warmUp(ready: () => void, setPhase: ReturnType<typeof useWarmupStore.getState>["setPhase"]) {
    // factory.glb "Enviroment" wall / floor kit (7 webp maps): fetched now, compiled and uploaded with the factory rig below.
    const kitReady: Promise<KitMaterials | null> =
      useViewportSettingsStore.getState().renderQuality === "performance" ? Promise.resolve(null) : preloadKitMaterials(gl);
    const scenes = useModelStore.getState().scenes;
    const root = new Group();
    const textures = new Set<Texture>();
    const instanced: InstancedMesh[] = [];
    const addWithInstances = (model: Object3D) => {
      root.add(model);
      model.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        // SceneInstances draws equipment as InstancedMesh, a separate program variant.
        const mesh = new InstancedMesh(node.geometry, node.material, 1);
        if (usesSharedDepth(node.material)) mesh.customDepthMaterial = instancedDepthMaterial;
        instanced.push(mesh);
        root.add(mesh);
        const materials: Material[] = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of materials)
          for (const value of Object.values(material))
            if (value && (value as Texture).isTexture) textures.add(value as Texture);
      });
    };
    const attempt = (label: string, build: () => void) => {
      try {
        build();
      } catch (error) {
        log("warning", `워밍업 건너뜀: ${label}`, error instanceof Error ? error.message : String(error));
      }
    };
    for (const url of MODEL_URLS) {
      const model = scenes[url];
      if (model) addWithInstances(model.clone(true));
    }
    // Procedural equipment (no GLB in MODEL_URLS), drawn instanced like the rest.
    addWithInstances(dockWarmupModel());
    for (const turn of TURNS) addWithInstances(conveyorTemplate(turn, scenes[MODEL.rail] ?? undefined).clone(true));
    for (const kind of GHOSTS) {
      const source = scenes[MODEL[kind]];
      if (!source) continue;
      attempt(`${kind} ghost`, () => {
        const ghost = buildModelGhost(kind, source).model;
        keepAlive.push(ghost);
        root.add(ghost);
      });
    }
    for (const turn of TURNS) {
      const ghost = buildConveyorGhost(turn, scenes[MODEL.rail] ?? undefined).model;
      keepAlive.push(ghost);
      root.add(ghost);
    }
    // 절차 생성 지오메트리(휜 컨베이어, 고스트, 도크)까지 WebGPU 가 읽을 수 있는 정점 포맷으로 맞춘다 (캐시되어 한 번만 훑는다)
    sanitizeObjectForWebGPU(root, "warmup");
    // The effect composer always draws the scene into a half-float target (linear output, no canvas sRGB encode):
    // compile for that target, otherwise every program is built for the canvas and again on the first real frame.
    const offscreen = isWebGPURenderer(gl) ? null : new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    const previousTarget = gl.getRenderTarget();
    const compiled: Promise<unknown> = isWebGPURenderer(gl)
      ? trackGpuJob(gl, gl.compileAsync(root, camera, scene))
      : compileInBatches(gl as WebGLRenderer, camera, [{ scene: root, target: scene }], () => { if (offscreen) gl.setRenderTarget(offscreen); }, () => { if (offscreen) gl.setRenderTarget(previousTarget); });
    compiled
      .then(async () => {
        if (!live()) return;
        if (isWebGPURenderer(gl)) for (const texture of textures) gl.initTexture(texture);
        else await initTexturesInBatches(gl as WebGLRenderer, textures);
        offscreen?.dispose();
      })
      .catch((error: unknown) => {
        // Warm-up is best effort: the first render compiles anything left over.
        log("warning", "셰이더 워밍업 실패", error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (!live()) {
          // 렌더러가 이미 해제됨: 남은 단계는 건너뛰고 인스턴스만 정리한다 (ready 는 새 렌더러의 워밍업이 호출한다).
          for (const mesh of instanced) mesh.dispose();
          return;
        }
        // Then the same programs for the factory lighting (and the template prop GLBs), so switching to it later does
        // not recompile. The startup screen waits for this (bounded so a missing file never blocks the app).
        setPhase("lighting");
        const factoryWarm = Promise.all([propsWarmed, kitReady])
          .then(([, kit]) => {
            if (!live()) return null;
            if (kit) for (const material of [kit.wall, kit.floor]) root.add(new Mesh(new PlaneGeometry(1, 1), material));
            return isWebGPURenderer(gl) ? null : warmFactoryPrograms(gl, camera, scene, root);
          })
          .then(async (summary) => {
            if (!live()) return;
            if (summary) console.info("[warmup] factory lighting", summary);
            const kit = await kitReady;
            // The kit's maps: initTexture again in case the rig warm-up skipped them (no-op when already uploaded).
            if (kit) for (const material of [kit.wall, kit.floor])
              for (const value of Object.values(material)) if (value && (value as Texture).isTexture) gl.initTexture(value as Texture);
          })
          .then(() => { if (live()) setPhase("post"); })
          .then(() => (isWebGPURenderer(gl) || !live() ? null : warmPostProcessing(gl as WebGLRenderer)))
          // Silhouette outline programs / WebGPU pipelines + full-size RTs: do this before first selection
          // (placement selects the new object and would otherwise compile/allocate synchronously).
          .then(() => (live() ? warmOutlinePrograms(gl as WebGLRenderer, camera, scene) : null))
          .then(() => { if (live()) setPhase("link"); })
          .then(() => (isWebGPURenderer(gl) || !live() ? null : linkPrograms(gl as WebGLRenderer)))
          .catch((error: unknown) => log("warning", "공장 조명 워밍업 실패", error instanceof Error ? error.message : String(error)));
        void Promise.race([factoryWarm, new Promise((resolve) => setTimeout(resolve, 120_000))]).then(() => {
          for (const mesh of instanced) mesh.dispose();
          if (!live()) return;
          warmed = true;
          ready();
        });
      });
    }
  }, [settled, gl, scene, camera, get]);
  return <Suspense fallback={null}><PropWarmup /></Suspense>;
}

/**
 * ANGLE links programs lazily: three's first use of a program (uniform / attribute lookup, error check) blocks until
 * the link finishes, which otherwise lands on the first template frame (~0.7 s). Touch every cached program here,
 * a few per frame so the loading screen keeps animating.
 */
async function linkPrograms(gl: WebGLRenderer) {
  const programs = (gl.info.programs ?? []) as unknown as { getUniforms: () => unknown; getAttributes: () => unknown }[];
  const started = performance.now();
  let frameStart = started;
  for (const program of programs) {
    program.getUniforms();
    program.getAttributes();
    if (performance.now() - frameStart > 12) {
      await nextFrame();
      frameStart = performance.now();
    }
  }
  console.info("[warmup] program link", { programs: programs.length, ms: Math.round(performance.now() - started) });
}


/**
 * Mounts the factory effect chain (selective bloom + AgX) for a few frames so the composer compiles its programs.
 * Unmounting would dispose those pass materials, and three then drops the programs and their shader-cache ids (a
 * later material gets a new id, so a new cache key): the warm materials are kept undisposed instead (a handful).
 */
async function warmPostProcessing(gl: WebGLRenderer) {
  const before = new Set(gl.info.programs ?? []);
  usePostWarmup.setState({ active: true });
  for (let i = 0; i < 4; i++) await nextFrame();
  const added = new Set((gl.info.programs ?? []).filter((p) => !before.has(p)));
  const dispose = Material.prototype.dispose;
  const kept: Material[] = [];
  Material.prototype.dispose = function (this: Material) {
    const program = (gl.properties.get(this) as { currentProgram?: unknown }).currentProgram;
    if (program && added.has(program as never)) kept.push(this);
    else dispose.call(this);
  };
  try {
    usePostWarmup.setState({ active: false });
    await nextFrame();
    await nextFrame();
  } finally {
    Material.prototype.dispose = dispose;
  }
  keptPostMaterials.push(...kept);
  console.info("[warmup] post-processing", { programs: added.size, keptMaterials: kept.length });
}

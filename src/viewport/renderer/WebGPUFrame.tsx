import { useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { applyRendererEnvironment } from "@/viewport/environment/applySceneEnvironment";
import { BufferGeometry } from "three";
import type { InstancedBufferAttribute, InterleavedBufferAttribute, Material, Object3D } from "three";
import { hasActiveOutlines } from "@/viewport/selection/SelectionOutline";
import {
  compositeWebGPUOutline,
  preloadWebGPUOutlines,
  renderWebGPUOutlines,
  rewarmWebGPUOutlineScene,
} from "@/viewport/selection/SilhouetteOutlinePass";
import { isWebGPURenderer } from "@/viewport/renderer/createRenderer";
import { isRendererLive } from "@/lib/three/rendererLifecycle";
import { whenIdle } from "@/lib/three/compileInBatches";
import { useSceneStore } from "@/stores/useSceneStore";
import { useModelStore } from "@/stores/useModelStore";
import { useWarmupStore } from "@/stores/useWarmupStore";
import { OVERLAY_LAYER, withoutOverlayLayer } from "@/viewport/overlayLayer";

/** 오버레이 합성 모듈 (three/webgpu를 쓰므로 WebGPU일 때만 늦게 불러온다). 불러오기 전에는 오버레이도 장면과 함께 그린다. */
let overlayComposite: typeof import("@/viewport/renderer/overlayCompositeWebGPU") | null = null;
/**
 * 오버레이(링크 경로·마크) 덧그리기 우선순위: 장면·아웃라인(1)과 축 기즈모(2) 뒤.
 * 기즈모 렌더가 내부 프레임버퍼를 캔버스 전체로 다시 블릿하므로, 그보다 먼저 캔버스에 그린 오버레이는 지워진다.
 */
const OVERLAY_PRIORITY = 3;
/** 아웃라인 디스플레이 합성: 축 기즈모 블릿(2) 뒤, 오버레이(3) 앞. */
const OUTLINE_COMPOSITE_PRIORITY = 2.5;
let reportedOverlayError = false;
let reportedOutlineCompositeError = false;

/** 모델 로드·설비 배치 뒤 아웃라인용 파이프라인을 다시 프리컴파일하기까지 기다리는 시간 (ms). 연속 편집을 한 번으로 묶는다. */
const OUTLINE_REWARM_DEBOUNCE_MS = 1200;

type InstancedGeometry = BufferGeometry & { isInstancedBufferGeometry?: boolean; instanceCount: number };

/** Geometries whose instanceCount was left at three's default (Infinity); recomputed every frame. */
const autoCount = new WeakSet<BufferGeometry>();
let reportedError = false;

/**
 * WebGLRenderer clamps an InstancedBufferGeometry's default instanceCount (Infinity) to the smallest
 * instanced attribute, but WebGPURenderer passes it straight to drawIndexed, which throws every frame.
 * drei Line/Edges (LineSegmentsGeometry) rely on that default, so derive the real count here.
 */
function instancedCount(geometry: BufferGeometry) {
  let count = Infinity;
  for (const attribute of Object.values(geometry.attributes)) {
    const instanced = attribute as (InstancedBufferAttribute | InterleavedBufferAttribute) & {
      isInstancedBufferAttribute?: boolean;
      data?: { isInstancedInterleavedBuffer?: boolean };
    };
    if (instanced.isInstancedBufferAttribute || instanced.data?.isInstancedInterleavedBuffer) count = Math.min(count, attribute.count);
  }
  return Number.isFinite(count) ? count : 0;
}

const TEXTURE_SLOTS = [
  "map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap", "alphaMap", "bumpMap", "lightMap", "envMap",
] as const;
/** Which texture slots each material was last built with (bit mask). */
const slotMask = new WeakMap<Material, number>();

/**
 * WebGLRenderer re-checks texture presence every frame, but WebGPURenderer keeps the node graph it built,
 * so a map switched to null later (R3F prop `map={cond ? null : texture}`) crashes TextureNode.update.
 * Rebuild the material whenever the set of present texture slots changes.
 */
function syncTextureSlots(material: Material) {
  const slots = material as unknown as Record<string, unknown>;
  let mask = 0;
  for (let i = 0; i < TEXTURE_SLOTS.length; i++) if (slots[TEXTURE_SLOTS[i]]) mask |= 1 << i;
  const previous = slotMask.get(material);
  if (previous !== undefined && previous !== mask) material.needsUpdate = true;
  slotMask.set(material, mask);
}

/**
 * Geometries disposed since the last frame. three's WebGPU backend frees their GPU buffers on dispose(), but a
 * RenderObject for a mesh that keeps using the geometry (React effect cleanup that re-runs, drei Line/Edges) can
 * keep the freed buffer, and every later submit is rejected ("Buffer used in submit while destroyed"), so the
 * canvas stops updating. Objects still using such a geometry get their render objects dropped (three rebuilds
 * them and re-uploads the geometry on the next draw).
 */
const disposedGeometries = new Set<BufferGeometry>();

/** Starts recording BufferGeometry.dispose() calls; returns the function that stops it. */
function trackGeometryDispose() {
  const original = BufferGeometry.prototype.dispose;
  const tracked = function (this: BufferGeometry) {
    disposedGeometries.add(this);
    original.call(this);
  };
  BufferGeometry.prototype.dispose = tracked;
  return () => {
    if (BufferGeometry.prototype.dispose === tracked) BufferGeometry.prototype.dispose = original;
    disposedGeometries.clear();
  };
}

/** Drops the WebGPU render objects of every scene object still drawing a geometry disposed since the last frame. */
function resetDisposedGeometryUsers(scene: Object3D) {
  if (disposedGeometries.size === 0) return;
  scene.traverse((node) => {
    const geometry = (node as Object3D & { geometry?: BufferGeometry }).geometry;
    if (geometry && disposedGeometries.has(geometry)) node.dispatchEvent({ type: "dispose" } as never);
  });
  disposedGeometries.clear();
}
function sanitize(object: Object3D) {
  const material = (object as Object3D & { material?: Material | Material[] }).material;
  if (Array.isArray(material)) material.forEach(syncTextureSlots);
  else if (material) syncTextureSlots(material);
  const geometry = (object as Object3D & { geometry?: InstancedGeometry }).geometry;
  if (geometry?.isInstancedBufferGeometry) {
    if (!Number.isFinite(geometry.instanceCount)) autoCount.add(geometry);
    if (autoCount.has(geometry)) geometry.instanceCount = instancedCount(geometry);
  }
  const mesh = object as Object3D & { isInstancedMesh?: boolean; count: number };
  if (mesh.isInstancedMesh && !Number.isFinite(mesh.count)) mesh.count = 0;
}

/**
 * Under WebGPU there is no EffectComposer (pmndrs postprocessing is WebGL-only), but several useFrame
 * callbacks use positive priorities, which turns R3F's automatic render off. Render at the composer's
 * priority (1) instead, so the frame order stays the same.
 */
export default function WebGPUFrame() {
  const gl = useThree((state) => state.gl);
  const get = useThree((state) => state.get);
  useEffect(() => {
    void preloadWebGPUOutlines();
    void import("@/viewport/renderer/overlayCompositeWebGPU").then((mod) => {
      overlayComposite = mod;
    });
  }, []);
  // 오버레이 레이어 오브젝트도 클릭되게 (R3F 레이캐스터 기본은 레이어 0만).
  const raycaster = useThree((state) => state.raycaster);
  useEffect(() => {
    raycaster.layers.enable(OVERLAY_LAYER);
  }, [raycaster]);
  useEffect(() => (isWebGPURenderer(gl) ? trackGeometryDispose() : undefined), [gl]);
  // New objects / instanced batches need their own outline-scene-target pipelines; build them when idle
  // (debounced) instead of on the next selected frame. Startup is covered by ModelWarmup.
  useEffect(() => {
    if (!isWebGPURenderer(gl)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let again = false;
    let disposed = false;
    const run = async () => {
      if (disposed || !useWarmupStore.getState().ready || !isRendererLive(get, gl)) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        await whenIdle();
        if (disposed || !isRendererLive(get, gl)) return;
        const { scene, camera } = get();
        await rewarmWebGPUOutlineScene(gl, scene, camera);
      } catch (error) {
        console.warn("[WebGPU] outline re-warm failed", error);
      } finally {
        running = false;
        if (again && !disposed) {
          again = false;
          schedule();
        }
      }
    };
    const schedule = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => void run(), OUTLINE_REWARM_DEBOUNCE_MS);
    };
    const unsubscribe = [
      useSceneStore.subscribe((state, previous) => {
        if (state.objects !== previous.objects) schedule();
      }),
      useModelStore.subscribe((state, previous) => {
        if (state.scenes !== previous.scenes) schedule();
      }),
    ];
    return () => {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
      for (const stop of unsubscribe) stop();
    };
  }, [gl, get]);
  useFrame(({ gl, scene, camera }) => {
    // AgX, exposure, output colour space: SceneEnvironment is the source of truth; re-apply here so
    // the values are current in the same frame as gl.render (HMR and first frame included).
    applyRendererEnvironment(gl);
    resetDisposedGeometryUsers(scene);
    scene.traverseVisible(sanitize);
    try {
      const draw = () => {
        if (hasActiveOutlines()) renderWebGPUOutlines(gl, scene, camera);
        else gl.render(scene, camera);
      };
      // 링크 경로·마크(오버레이 레이어)는 AgX 프레임버퍼 블릿에 섞이면 toneMapped=false가 무시되고, Linear 출력이라
      // sRGB 인코딩도 빠져 어둡고 탁해진다. 합성 모듈이 준비되면 장면에서 빼고 OVERLAY_PRIORITY에서 따로 덧그린다.
      if (overlayComposite) withoutOverlayLayer(camera, draw);
      else draw();
    } catch (error) {
      // One bad draw must not kill the frame loop; log once instead of every frame.
      if (!reportedError) console.error("[WebGPU] render failed", error);
      reportedError = true;
    }
  }, 1);
  useFrame(({ gl }) => {
    try {
      compositeWebGPUOutline(gl as never);
    } catch (error) {
      if (!reportedOutlineCompositeError) console.error("[WebGPU] outline composite failed", error);
      reportedOutlineCompositeError = true;
    }
  }, OUTLINE_COMPOSITE_PRIORITY);
  useFrame(({ gl, scene, camera }) => {
    if (!overlayComposite) return;
    try {
      overlayComposite.renderOverlayWebGPU(gl as never, scene, camera);
    } catch (error) {
      if (!reportedOverlayError) console.error("[WebGPU] overlay pass failed", error);
      reportedOverlayError = true;
    }
  }, OVERLAY_PRIORITY);
  return null;
}

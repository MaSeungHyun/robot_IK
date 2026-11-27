import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { RENDER_QUALITY, type RenderQuality } from "@/constants/viewport";
import { createSettingsStorage } from "@/lib/storage/settingsStorage";
import { clampSceneLight, sanitizeSceneLight, SCENE_LIGHT_DEFAULT } from "@/viewport/environment/sceneLightConfig";

export type ShadowQuality = "off" | "low" | "high";

const SHADOW_QUALITIES: readonly ShadowQuality[] = ["off", "low", "high"];

/** User preferences only (no scene/layout data); persisted in localStorage (SETTINGS_STORAGE_KEY). */
interface ViewportSettings {
  renderQuality: RenderQuality;
  bloomEnabled: boolean;
  shadowQuality: ShadowQuality;
  /** Dev-only r3f-perf overlay (Shift+P). */
  perfOverlay: boolean;
  /** Perf bar expanded into trend graphs. */
  perfExpanded: boolean;
  /** Top-down minimap at the viewport's bottom-left. */
  minimap: boolean;
  /** Steel deck ceiling with trusses and LED panels inside rooms. */
  ceiling: boolean;
  /** Progressive template load: chunks revealed with the auto-layout drop-in. */
  loadAnimation: boolean;
  /** Use three's WebGPURenderer (falls back to WebGL when unavailable). Off = WebGL. */
  webgpu: boolean;
  /** Edge smoothing. WebGL: composer MSAA. WebGPU: canvas MSAA (applied when the renderer is created). */
  antialias: boolean;
  /** 새 프로젝트의 "자동 연결" 기본값. 템플릿에 값이 있으면 템플릿이 우선한다. */
  autoConnect: boolean;
  /** Blender Scene Light처럼 앰비언트 라이트로 씬 전체를 균일하게 밝힌다. 0이면 꺼짐. */
  sceneLight: number;
}

export type ActiveRenderer = "webgl" | "webgpu";

interface ViewportSettingsState extends ViewportSettings {
  /**
   * Transient (never persisted): fullscreen minimap covers the 3D view, so the scene renders in
   * performance mode without shadows/bloom. User prefs stay untouched; read via the select* helpers.
   */
  minimapFullscreen: boolean;
  /** Transient: the renderer the Canvas actually created (null until it exists). */
  activeRenderer: ActiveRenderer | null;
  /** Transient: why WebGPU was requested but WebGL runs (null = no notice). */
  rendererNotice: string | null;
  /** Transient: WebGPU init failed this session; the Canvas remounts as WebGL until the option is toggled. */
  webgpuFailed: boolean;
  setActiveRenderer: (renderer: ActiveRenderer, notice: string | null) => void;
  setWebGPUFailed: (failed: boolean) => void;
  setWebGPU: (enabled: boolean) => void;
  setMinimapFullscreen: (open: boolean) => void;
  setRenderQuality: (quality: RenderQuality) => void;
  setBloomEnabled: (enabled: boolean) => void;
  setShadowQuality: (quality: ShadowQuality) => void;
  togglePerfOverlay: () => void;
  togglePerfExpanded: () => void;
  toggleMinimap: () => void;
  setCeiling: (enabled: boolean) => void;
  setLoadAnimation: (enabled: boolean) => void;
  setAntialias: (enabled: boolean) => void;
  setAutoConnectDefault: (enabled: boolean) => void;
  setSceneLight: (intensity: number) => void;
  /** 저장된 뷰포트 설정을 기본값으로 되돌린다. persist 가 곧바로 반영한다. */
  resetSettings: () => void;
}

const DEFAULT_SETTINGS: ViewportSettings = {
  renderQuality: "balanced",
  bloomEnabled: true,
  shadowQuality: "high",
  perfOverlay: false,
  perfExpanded: false,
  minimap: false,
  ceiling: true,
  loadAnimation: true,
  webgpu: false,
  antialias: true,
  autoConnect: true,
  sceneLight: SCENE_LIGHT_DEFAULT,
};

/** 설정 저장 키 (localStorage, 버전 포함). 스키마가 바뀌면 v 를 올리고 migrate 에서 옮긴다 */
export const SETTINGS_STORAGE_KEY = "factory-simulator:settings:v1";
const SETTINGS_VERSION = 1;

/** Per-field validation: anything missing or invalid falls back to its default. */
function sanitize(raw: unknown): ViewportSettings {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    renderQuality:
      typeof value.renderQuality === "string" && value.renderQuality in RENDER_QUALITY
        ? (value.renderQuality as RenderQuality)
        : DEFAULT_SETTINGS.renderQuality,
    bloomEnabled:
      typeof value.bloomEnabled === "boolean" ? value.bloomEnabled : DEFAULT_SETTINGS.bloomEnabled,
    shadowQuality: SHADOW_QUALITIES.includes(value.shadowQuality as ShadowQuality)
      ? (value.shadowQuality as ShadowQuality)
      : DEFAULT_SETTINGS.shadowQuality,
    perfOverlay:
      typeof value.perfOverlay === "boolean" ? value.perfOverlay : DEFAULT_SETTINGS.perfOverlay,
    perfExpanded:
      typeof value.perfExpanded === "boolean" ? value.perfExpanded : DEFAULT_SETTINGS.perfExpanded,
    minimap: typeof value.minimap === "boolean" ? value.minimap : DEFAULT_SETTINGS.minimap,
    ceiling: typeof value.ceiling === "boolean" ? value.ceiling : DEFAULT_SETTINGS.ceiling,
    loadAnimation: typeof value.loadAnimation === "boolean" ? value.loadAnimation : DEFAULT_SETTINGS.loadAnimation,
    webgpu: typeof value.webgpu === "boolean" ? value.webgpu : DEFAULT_SETTINGS.webgpu,
    antialias: typeof value.antialias === "boolean" ? value.antialias : DEFAULT_SETTINGS.antialias,
    autoConnect: typeof value.autoConnect === "boolean" ? value.autoConnect : DEFAULT_SETTINGS.autoConnect,
    sceneLight: sanitizeSceneLight(value.sceneLight),
  };
}

export const useViewportSettingsStore = create<ViewportSettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      minimapFullscreen: false,
      activeRenderer: null,
      rendererNotice: null,
      webgpuFailed: false,
      setActiveRenderer: (activeRenderer, rendererNotice) => set({ activeRenderer, rendererNotice }),
      setWebGPUFailed: (webgpuFailed) => set({ webgpuFailed }),
      setWebGPU: (webgpu) => set({ webgpu, webgpuFailed: false, rendererNotice: null }),
      setMinimapFullscreen: (minimapFullscreen) => set({ minimapFullscreen }),
      setRenderQuality: (renderQuality) => set({ renderQuality }),
      setBloomEnabled: (bloomEnabled) => set({ bloomEnabled }),
      setShadowQuality: (shadowQuality) => set({ shadowQuality }),
      togglePerfOverlay: () => set((state) => ({ perfOverlay: !state.perfOverlay })),
      togglePerfExpanded: () => set((state) => ({ perfExpanded: !state.perfExpanded })),
      toggleMinimap: () =>
        set((state) => ({ minimap: !state.minimap, minimapFullscreen: false })),
      setCeiling: (ceiling) => set({ ceiling }),
      setLoadAnimation: (loadAnimation) => set({ loadAnimation }),
      setAntialias: (antialias) => set({ antialias }),
      setAutoConnectDefault: (autoConnect) => set({ autoConnect }),
      setSceneLight: (sceneLight) => set({ sceneLight: clampSceneLight(sceneLight) }),
      resetSettings: () =>
        set({
          ...DEFAULT_SETTINGS,
          // 런타임 렌더러 상태는 유지하고, WebGPU 실패 잠금만 풀어 기본 선택(WebGL)이 다시 적용되게 한다.
          webgpuFailed: false,
          rendererNotice: null,
        }),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      version: SETTINGS_VERSION,
      // 값이 깨져 있으면 persist 의 hydrate 에서 잡혀 기본값이 유지된다. 옛 sf_settings 쿠키는 첫 읽기에서 옮겨 온다.
      storage: createJSONStorage(() => createSettingsStorage()),
      partialize: ({ renderQuality, bloomEnabled, shadowQuality, perfOverlay, perfExpanded, minimap, ceiling, loadAnimation, webgpu, antialias, autoConnect, sceneLight }) => ({
        renderQuality,
        bloomEnabled,
        shadowQuality,
        perfOverlay,
        perfExpanded,
        minimap,
        ceiling,
        loadAnimation,
        webgpu,
        antialias,
        autoConnect,
        sceneLight,
      }),
      // Future schema changes: transform `persisted` by `version` here; sanitize() covers the rest.
      migrate: (persisted) => sanitize(persisted),
      merge: (persisted, current) => ({ ...current, ...sanitize(persisted) }),
    },
  ),
);

/** Effective render settings for the scene (performance overrides while the minimap is fullscreen). */
export const selectRenderQuality = (state: ViewportSettingsState): RenderQuality =>
  state.minimapFullscreen ? "performance" : state.renderQuality;
export const selectBloomEnabled = (state: ViewportSettingsState) =>
  !state.minimapFullscreen && state.bloomEnabled;
export const selectShadowQuality = (state: ViewportSettingsState): ShadowQuality =>
  state.minimapFullscreen ? "off" : state.shadowQuality;
export const selectAntialias = (state: ViewportSettingsState) =>
  !state.minimapFullscreen && state.antialias;

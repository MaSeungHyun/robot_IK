import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { RENDER_QUALITY, type RenderQuality } from "@/constants/viewport";
import { createSettingsStorage } from "@/lib/storage/settingsStorage";
import { clampSceneLight, sanitizeSceneLight, SCENE_LIGHT_DEFAULT } from "@/viewport/environment/sceneLightConfig";

export type ShadowQuality = "off" | "low" | "high";

/** 월드(HDR) 환경 원본. custom 은 사용자가 불러온 .hdr/.exr 파일 (IndexedDB 에 보관). */
export type HdrSource = "factory" | "none" | "custom";
const HDR_SOURCES: readonly HdrSource[] = ["factory", "none", "custom"];

/** 뷰포트 배경. default 는 기존 화면(프리셋 기본 배경), color 는 단색, hdr 는 환경 HDR 을 배경으로 보여준다. */
export type BackgroundMode = "default" | "color" | "hdr";
const BACKGROUND_MODES: readonly BackgroundMode[] = ["default", "color", "hdr"];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const HDR_INTENSITY_MIN = 0;
export const HDR_INTENSITY_MAX = 3;
export const EXPOSURE_MIN = 0.2;
export const EXPOSURE_MAX = 3;
/** 입력란에서 직접 쓸 수 있는 절대 한계 (슬라이더 범위보다 넓다). */
export const HDR_INTENSITY_HARD_MAX = 100;
export const EXPOSURE_HARD_MIN = 0.01;
export const EXPOSURE_HARD_MAX = 100;
export const ROTATION_HARD = 3600;
const clampRange = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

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
  /** 월드 HDR 원본. */
  hdrSource: HdrSource;
  /** 불러온 HDR 파일 이름 (hdrSource 가 custom 일 때 표시). */
  hdrCustomName: string | null;
  /** 프리셋별 기본 HDR 강도에 곱하는 배율. */
  hdrIntensity: number;
  /** 톤매핑 노출. */
  exposure: number;
  /** 배경 표시 방식. */
  backgroundMode: BackgroundMode;
  /** backgroundMode 가 color 일 때의 배경 색. */
  backgroundColor: string;
  /** HDR 배경 밝기 배율. */
  backgroundIntensity: number;
  /** HDR 배경 흐림 (0 선명 ~ 1 가장 흐림). */
  backgroundBlur: number;
  /** HDR 환경(조명·반사·배경)의 Z축 회전, 도(degree). */
  hdrRotation: number;
}

export type ActiveRenderer = "webgl" | "webgpu";

interface ViewportSettingsState extends ViewportSettings {
  /**
   * Transient (never persisted): fullscreen minimap covers the 3D view, so the scene renders in
   * performance mode without shadows/bloom. User prefs stay untouched; read via the select* helpers.
   */
  minimapFullscreen: boolean;
  /** Transient: 사용자 HDR 파일이 바뀔 때마다 올라가 씬이 다시 불러오게 한다. */
  hdrCustomRevision: number;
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
  setHdrSource: (source: HdrSource) => void;
  setHdrIntensity: (intensity: number) => void;
  setExposure: (exposure: number) => void;
  setBackgroundMode: (mode: BackgroundMode) => void;
  setBackgroundColor: (color: string) => void;
  setBackgroundIntensity: (intensity: number) => void;
  setBackgroundBlur: (blur: number) => void;
  setHdrRotation: (degrees: number) => void;
  /** 프로젝트의 월드 설정을 적용한다. 없거나 값이 깨진 항목은 기본값. */
  loadWorld: (world: unknown) => void;
  /** 불러온 HDR 파일 이름을 기록하고 custom 으로 전환한다. 파일 본체는 hdrFileStore 에 있다. */
  setCustomHdr: (name: string) => void;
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
  hdrSource: "factory",
  hdrCustomName: null,
  hdrIntensity: 1,
  exposure: 1,
  backgroundMode: "default",
  backgroundColor: "#101820",
  backgroundIntensity: 1,
  backgroundBlur: 0,
  hdrRotation: 0,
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
    hdrSource: HDR_SOURCES.includes(value.hdrSource as HdrSource) ? (value.hdrSource as HdrSource) : DEFAULT_SETTINGS.hdrSource,
    hdrCustomName: typeof value.hdrCustomName === "string" ? value.hdrCustomName : null,
    hdrIntensity: clampRange(value.hdrIntensity, HDR_INTENSITY_MIN, HDR_INTENSITY_HARD_MAX, DEFAULT_SETTINGS.hdrIntensity),
    exposure: clampRange(value.exposure, EXPOSURE_HARD_MIN, EXPOSURE_HARD_MAX, DEFAULT_SETTINGS.exposure),
    backgroundMode: BACKGROUND_MODES.includes(value.backgroundMode as BackgroundMode)
      ? (value.backgroundMode as BackgroundMode)
      : DEFAULT_SETTINGS.backgroundMode,
    backgroundColor:
      typeof value.backgroundColor === "string" && HEX_COLOR.test(value.backgroundColor)
        ? value.backgroundColor
        : DEFAULT_SETTINGS.backgroundColor,
    backgroundIntensity: clampRange(value.backgroundIntensity, HDR_INTENSITY_MIN, HDR_INTENSITY_HARD_MAX, DEFAULT_SETTINGS.backgroundIntensity),
    backgroundBlur: clampRange(value.backgroundBlur, 0, 1, DEFAULT_SETTINGS.backgroundBlur),
    hdrRotation: clampRange(value.hdrRotation, -ROTATION_HARD, ROTATION_HARD, DEFAULT_SETTINGS.hdrRotation),
  };
}

/** 프로젝트(scene.json)에 함께 저장되는 월드 설정 항목. */
export const WORLD_KEYS = [
  "sceneLight",
  "hdrSource",
  "hdrCustomName",
  "hdrIntensity",
  "exposure",
  "backgroundMode",
  "backgroundColor",
  "backgroundIntensity",
  "backgroundBlur",
  "hdrRotation",
] as const;
export type WorldSettings = Pick<ViewportSettings, (typeof WORLD_KEYS)[number]>;

export function pickWorld(source: WorldSettings): WorldSettings {
  return Object.fromEntries(WORLD_KEYS.map((key) => [key, source[key]])) as WorldSettings;
}

/** 기본값과 모두 같으면 true. 기본 월드는 프로젝트 파일에 적지 않는다. */
export function isDefaultWorld(world: WorldSettings): boolean {
  return WORLD_KEYS.every((key) => world[key] === DEFAULT_SETTINGS[key]);
}

export const useViewportSettingsStore = create<ViewportSettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      minimapFullscreen: false,
      activeRenderer: null,
      rendererNotice: null,
      webgpuFailed: false,
      hdrCustomRevision: 0,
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
      setHdrSource: (hdrSource) => set({ hdrSource }),
      setHdrIntensity: (hdrIntensity) => set({ hdrIntensity: clampRange(hdrIntensity, HDR_INTENSITY_MIN, HDR_INTENSITY_HARD_MAX, 1) }),
      setExposure: (exposure) => set({ exposure: clampRange(exposure, EXPOSURE_HARD_MIN, EXPOSURE_HARD_MAX, 1) }),
      setBackgroundMode: (backgroundMode) => set({ backgroundMode }),
      setBackgroundColor: (backgroundColor) => {
        if (HEX_COLOR.test(backgroundColor)) set({ backgroundColor });
      },
      setBackgroundIntensity: (backgroundIntensity) =>
        set({ backgroundIntensity: clampRange(backgroundIntensity, HDR_INTENSITY_MIN, HDR_INTENSITY_HARD_MAX, 1) }),
      setBackgroundBlur: (backgroundBlur) => set({ backgroundBlur: clampRange(backgroundBlur, 0, 1, 0) }),
      setHdrRotation: (hdrRotation) => set({ hdrRotation: clampRange(hdrRotation, -ROTATION_HARD, ROTATION_HARD, 0) }),
      loadWorld: (world) =>
        set((state) => ({ ...pickWorld(sanitize(world)), hdrCustomRevision: state.hdrCustomRevision + 1 })),
      setCustomHdr: (hdrCustomName) =>
        set((state) => ({ hdrSource: "custom", hdrCustomName, hdrCustomRevision: state.hdrCustomRevision + 1 })),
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
      partialize: ({ renderQuality, bloomEnabled, shadowQuality, perfOverlay, perfExpanded, minimap, ceiling, loadAnimation, webgpu, antialias, autoConnect, sceneLight, hdrSource, hdrCustomName, hdrIntensity, exposure, backgroundMode, backgroundColor, backgroundIntensity, backgroundBlur, hdrRotation }) => ({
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
        hdrSource,
        hdrCustomName,
        hdrIntensity,
        exposure,
        backgroundMode,
        backgroundColor,
        backgroundIntensity,
        backgroundBlur,
        hdrRotation,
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

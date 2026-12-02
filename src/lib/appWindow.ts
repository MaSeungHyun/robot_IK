import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { markSkipAutoLoginOnce } from "@/lib/autoLogin";
import { isCompanyId, type CompanyId } from "@/types/company";
import type { ProjectIpcResult, ProjectOpenResult, ProjectSummary } from "@/types/project";
import type { SceneTemplate } from "@/types/sceneTemplate";
import type {
  CachedServerAsset,
  ServerAsset,
  ServerAssetCacheStatus,
  ServerAssetPrepareProgress,
  ServerAssetPrepareResult,
  ServerAssetDownloadProgress,
  ServerIpcResult,
  ServerSession,
} from "@/types/server";

/** 타이틀바 배경(--titlebar-bg)과 같은 기본 색 */
const TITLE_BAR_COLOR = "#121417";

/** 타이틀바 아이콘·글자(--titlebar-fg)와 같은 윈도우 버튼 심볼 색 */
const TITLE_BAR_SYMBOL_COLOR = "#f2f5f6";

/** electron/preload.cjs 가 노출하는 스플래시 진행률. status/detail 은 현재 로딩 단계 문구 */
export interface SplashProgress {
  percent: number;
  done: boolean;
  status?: string;
  detail?: string;
}

interface ElectronAppApi {
  /** 첫 화면 준비 완료를 알린다. 메인 창이 실제로 보이면 resolve 된다 */
  ready: () => Promise<void>;
  /** 윈도우 버튼 오버레이 색을 헤더와 맞춘다. 높이(테두리)는 메인이 유지한다 */
  setTitleBarOverlay?: (options: { color: string; symbolColor: string }) => Promise<void>;
  /** 캐시를 무시하고 렌더러를 다시 불러온다 */
  reloadIgnoringCache?: () => Promise<void>;
  /** 메인 프로세스의 process.platform */
  platform?: string;
  /** 메인 창의 실제 로딩 진행률을 스플래시 창에 전달한다 */
  reportSplashProgress?: (payload: SplashProgress) => void;
  /** 스플래시 창이 메인 창의 진행률을 구독한다 */
  onSplashProgress?: (callback: (payload: SplashProgress) => void) => () => void;
  /** 시뮬레이션이 실행 중이면 OS가 앱을 절전하지 않게 한다 */
  setSimulationPowerSave?: (enabled: boolean) => void;
  /** 로그인 창에서 선택한 회사로 프로젝트 매니저 창을 연다 */
  openWorkspace?: (companyId: CompanyId) => Promise<void>;
  /** 매니저에서 선택한 프로젝트를 편집기 창으로 연다 */
  openProjectWindow?: (projectPath: string) => Promise<void>;
  /** 편집기 창이 열릴 때 메인 프로세스가 넘겨 준 프로젝트 경로 */
  pendingProjectPath?: string | null;
  /** 시뮬레이터 창을 닫고 로그인 창으로 돌아간다 */
  switchCompany?: () => Promise<void>;
  /** 앱을 종료한다 */
  quit?: () => Promise<void>;
  /** 메인 창 닫기/종료를 렌더러가 확인한 뒤 진행한다 */
  allowClose?: (reason?: "close" | "quit") => Promise<void>;
  /** 저장 확인을 취소해 닫기 요청을 해제한다 */
  dismissClose?: () => Promise<void>;
  /** 창 닫기(X) 또는 앱 종료 요청을 받는다 */
  onCloseRequested?: (callback: (reason: "close" | "quit") => void) => () => void;
  /** 패키지 버전 (preload에서 동기적으로 읽음) */
  appVersion?: string;
  /** 시뮬레이터 창의 회사 id를 시작 시점에 동기적으로 읽는다 */
  getCompanyId?: () => CompanyId | null;
  /** 네이티브 창 제목을 바꾼다 */
  setWindowTitle?: (title: string) => Promise<void>;
  /** 현재 창을 최소화한다 */
  minimizeWindow?: () => Promise<void>;
  /** 현재 창을 최대화하거나 이전 크기로 되돌린다 */
  toggleMaximizeWindow?: () => Promise<boolean>;
  /** 현재 창을 닫는다. 저장 확인은 기존 close 흐름을 탄다 */
  closeWindow?: () => Promise<void>;
  /** 현재 창이 최대화되어 있는지 */
  isWindowMaximized?: () => Promise<boolean>;
  /** 최대화 상태 변화를 구독한다 */
  onWindowMaximizeChange?: (callback: (maximized: boolean) => void) => () => void;
  /** Documents/Grapicar/Simulator 프로젝트 파일 작업 */
  projects?: {
    root: () => Promise<ProjectIpcResult<{ root: string; projects: string }>>;
    list: () => Promise<ProjectIpcResult<{ projects: ProjectSummary[]; recents: ProjectSummary[]; root: string; projectsDir?: string }>>;
    create: (payload: { name: string; companyId?: CompanyId; template?: SceneTemplate | null; directory?: string }) => Promise<ProjectIpcResult<ProjectOpenResult>>;
    open: (projectPath: string) => Promise<ProjectIpcResult<ProjectOpenResult>>;
    save: (payload: { path: string; scene: SceneTemplate; thumbnail?: Uint8Array | null; turntable?: Uint8Array | null }) => Promise<ProjectIpcResult<ProjectSummary>>;
    readTurntable: (projectPath: string) => Promise<ProjectIpcResult<string | null>>;
    reveal: (projectPath: string) => Promise<ProjectIpcResult<{ revealed: boolean }>>;
    delete: (projectPath: string) => Promise<ProjectIpcResult<{ path: string }>>;
    rename: (payload: { path: string; name: string }) => Promise<ProjectIpcResult<ProjectSummary>>;
    migrate: (payload: { templates: readonly SceneTemplate[]; companyId?: CompanyId }) => Promise<ProjectIpcResult<{ created: ProjectSummary[]; skipped: { id: string; reason: string }[]; root: string }>>;
    pick: () => Promise<ProjectIpcResult<ProjectOpenResult | null>>;
    chooseLocation: () => Promise<ProjectIpcResult<string | null>>;
    revealRoot: () => Promise<ProjectIpcResult<{ revealed: boolean; path: string }>>;
  };
  onMenuSave?: (callback: () => void) => () => void;
  /** Factory Simulator Server (electron/serverClient.cjs). 토큰은 메인 프로세스에만 있다 */
  server?: {
    /** 편집기 창의 프로젝트 범위 토큰 (simulator-asset://project/<scope>/...). 편집기 창이 아니면 null */
    assetScope?: string | null;
    login: (payload: { username: string; password: string }) => Promise<ServerIpcResult<ServerSession>>;
    ping: () => Promise<ServerIpcResult<boolean>>;
    logout: () => Promise<ServerIpcResult<null>>;
    session: () => Promise<ServerIpcResult<ServerSession | null>>;
    assetsList: () => Promise<ServerIpcResult<{ companyId: string; items: ServerAsset[] }>>;
    assetThumbnail: (payload: { id: string; version: string; thumbnailRev?: string | null }) => Promise<ServerIpcResult<string | null>>;
    assetDownload: (payload: { id: string }) => Promise<ServerIpcResult<CachedServerAsset>>;
    assetCacheStatus: () => Promise<ServerIpcResult<ServerAssetCacheStatus>>;
    assetDelete: (payload: { id: string; version: string }) => Promise<ServerIpcResult<ServerAssetCacheStatus>>;
    onDownloadProgress: (callback: (progress: ServerAssetDownloadProgress) => void) => () => void;
    /** 프로젝트를 열 때(스플래시) 이 프로젝트가 쓰는 에셋을 확인하고 없거나 바뀐 것을 받는다 */
    assetsPrepare: (payload: { refs: { id: string; version: string }[] }) => Promise<ServerIpcResult<ServerAssetPrepareResult>>;
    onPrepareProgress: (callback: (progress: ServerAssetPrepareProgress) => void) => () => void;
  };
}

declare global {
  interface Window {
    electronApp?: ElectronAppApi;
  }
}

interface AppWindowState {
  /** 사용자에게 화면이 보이는지. 웹은 처음부터, 일렉트론은 스플래시가 닫히고 메인 창이 뜬 뒤 */
  shown: boolean;
}

/** 앱 창 표시 상태. preload 가 없으면(웹 · 오류) 기다리지 않고 바로 보이는 것으로 둔다 */
export const appWindow = createStore<AppWindowState>(() => ({
  shown: typeof window === "undefined" || !window.electronApp,
}));

let readySent = false;

/** 첫 화면 준비가 끝났음을 알린다. 일렉트론이면 메인 창을 띄우고 스플래시를 닫는다 (한 번만) */
export function revealAppWindow() {
  const api = window.electronApp;

  if (readySent || !api) return;

  readySent = true;

  void api
    .ready()
    .catch((error: unknown) => console.error("Failed to reveal the app window:", error))
    .finally(() => appWindow.setState({ shown: true }));
}

export function isAppWindowShown() {
  return appWindow.getState().shown;
}

export function useAppWindowShown() {
  return useStore(appWindow, (state) => state.shown);
}

/** CSS 색 문자열을 #rrggbb 로 바꾼다. 실패하면 fallback. */
function cssColorToHex(value: string, fallback: string) {
  const text = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if (hex) {
    const raw = hex[1];
    return raw.length === 3 ? `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}` : `#${raw}`;
  }
  const rgb = /^rgba?\(\s*([0-9]+)[\s,]+([0-9]+)[\s,]+([0-9]+)/i.exec(text);
  if (!rgb) return fallback;
  const channel = (n: string) => Number(n).toString(16).padStart(2, "0");
  return `#${channel(rgb[1])}${channel(rgb[2])}${channel(rgb[3])}`;
}

/** 헤더 토큰을 읽어 일렉트론 윈도우 버튼 색을 맞춘다. 웹에서는 아무 것도 하지 않는다. */
/** 캐시를 건너뛰고 앱을 다시 불러온다. 일렉트론이면 메인 프로세스의 reloadIgnoringCache, 아니면 브라우저 reload */
export function reloadAppIgnoringCache() {
  const api = window.electronApp?.reloadIgnoringCache;
  if (api) {
    void api().catch((error: unknown) => {
      console.error("Failed to reload the app:", error);
      window.location.reload();
    });
    return;
  }

  window.location.reload();
}

export function syncTitleBarOverlay() {
  const api = window.electronApp?.setTitleBarOverlay;
  if (!api) return;

  const header = document.querySelector(".electron-editor-header, .electron-window-header");
  const styles = getComputedStyle(header ?? document.documentElement);
  const color = cssColorToHex(
    (header ? styles.backgroundColor : styles.getPropertyValue("--titlebar-bg")) || TITLE_BAR_COLOR,
    TITLE_BAR_COLOR,
  );
  const symbolColor = cssColorToHex(
    (header ? styles.color : styles.getPropertyValue("--titlebar-fg")) || TITLE_BAR_SYMBOL_COLOR,
    TITLE_BAR_SYMBOL_COLOR,
  );

  void api({ color, symbolColor }).catch((error: unknown) => {
    console.error("Failed to sync the title bar overlay:", error);
  });
}

/** 메인 창의 실제 로딩 진행률과 단계 문구를 스플래시에 보낸다. 끝나기 전에는 100%로 올리지 않는다 */
export function reportSplashProgress(percent: number, done = false, status?: string, detail?: string) {
  const api = window.electronApp?.reportSplashProgress;
  if (!api) return;

  const value = Number(percent);
  if (!Number.isFinite(value)) return;

  const payload: SplashProgress = {
    percent: done ? 100 : Math.max(0, Math.min(99, value)),
    done,
  };
  const nextStatus = status?.replace(/\s+/g, " ").trim();
  const nextDetail = detail?.replace(/\s+/g, " ").trim();
  if (nextStatus) payload.status = nextStatus;
  if (nextDetail) payload.detail = nextDetail;

  api(payload);
}

/** 일렉트론 맥 앱인지. 타이틀바 신호등 여백을 나눌 때 쓴다 */
export function isMacAppWindow() {
  return window.electronApp?.platform === "darwin";
}

/** 일렉트론 윈도우 앱인지. 네이티브 캡션 버튼 여백을 나눌 때 쓴다 */
export function isWindowsAppWindow() {
  return window.electronApp?.platform === "win32";
}

/** 시뮬레이션이 재생 중이면 OS 절전을 막는다. 웹이거나 preload가 없으면 아무 것도 하지 않는다. */
export function setSimulationPowerSave(enabled: boolean) {
  window.electronApp?.setSimulationPowerSave?.(enabled);
}

/** preload가 알고 있는 회사 id. 쿼리가 없을 때 스토어 초기화에 쓴다 */
export function readPreloadCompanyId(): CompanyId | null {
  const value = window.electronApp?.getCompanyId?.();
  return isCompanyId(value) ? value : null;
}

/** 편집기 창이 열릴 때 메인이 넘겨 준 프로젝트 경로 */
export function readPendingProjectPath() {
  const path = window.electronApp?.pendingProjectPath;
  return typeof path === "string" && path.trim() ? path : null;
}

/** 프로젝트 매니저에서 편집기 창을 연다. 지원되지 않으면 false. */
export function openProjectEditorWindow(projectPath: string) {
  const api = window.electronApp?.openProjectWindow;
  if (!api) return false;
  void api(projectPath).catch((error: unknown) => console.error("Failed to open the project editor window:", error));
  return true;
}

export function openWorkspaceWindow(companyId: CompanyId) {
  const api = window.electronApp?.openWorkspace;
  if (!api || !isCompanyId(companyId)) return Promise.resolve(false);

  return api(companyId)
    .then(() => true)
    .catch((error: unknown) => {
      console.error("Failed to open the workspace window:", error);
      throw error;
    });
}

/** 시뮬레이터 창을 닫고 로그인 창으로 돌아간다. Electron API가 없으면 false */
export function switchCompanyWindow() {
  const api = window.electronApp?.switchCompany;
  if (!api) return false;

  markSkipAutoLoginOnce();
  void api().catch((error: unknown) => {
    console.error("Failed to switch the company window:", error);
  });
  return true;
}

/** 일렉트론 앱을 종료한다. preload가 없으면 창만 닫는다. */
export function quitAppWindow() {
  const api = window.electronApp?.quit;
  if (api) {
    void api().catch((error: unknown) => {
      console.error("Failed to quit the app:", error);
    });
    return;
  }
  window.close();
}

/** 메인 창의 닫기/종료 요청(창 X, Cmd+Q 등)을 구독한다. */
export function onAppWindowCloseRequested(callback: (reason: "close" | "quit") => void) {
  const api = window.electronApp?.onCloseRequested;
  if (!api) return () => {};
  return api(callback);
}

/** 저장 확인 후 창을 닫거나 앱을 종료한다. */
export function allowAppWindowClose(reason: "close" | "quit" = "quit") {
  const api = window.electronApp?.allowClose;
  if (api) {
    void api(reason).catch((error: unknown) => {
      console.error("Failed to close the app window:", error);
    });
    return;
  }
  if (reason === "quit") {
    quitAppWindow();
    return;
  }
  window.close();
}

/** 창 닫기 확인을 취소했음을 메인 프로세스에 알린다. */
export function dismissAppWindowClose() {
  const api = window.electronApp?.dismissClose;
  if (!api) return;
  void api().catch((error: unknown) => {
    console.error("Failed to dismiss the close request:", error);
  });
}

/** 현재 일렉트론 창을 최소화한다. */
export function minimizeAppWindow() {
  const api = window.electronApp?.minimizeWindow;
  if (!api) return;
  void api().catch((error: unknown) => {
    console.error("Failed to minimize the window:", error);
  });
}

/** 현재 창을 최대화하거나 이전 크기로 되돌린다. 최대화 여부를 돌려준다. */
export function toggleMaximizeAppWindow() {
  const api = window.electronApp?.toggleMaximizeWindow;
  if (!api) return Promise.resolve(false);
  return api().catch((error: unknown) => {
    console.error("Failed to toggle the window maximize state:", error);
    return false;
  });
}

/** 현재 창을 닫는다. 저장 확인은 메인 프로세스의 close 흐름을 그대로 탄다. */
export function closeCurrentAppWindow() {
  const api = window.electronApp?.closeWindow;
  if (!api) return;
  void api().catch((error: unknown) => {
    console.error("Failed to close the window:", error);
  });
}

/** 현재 창이 최대화되어 있는지 읽는다. */
export function isAppWindowMaximized() {
  const api = window.electronApp?.isWindowMaximized;
  if (!api) return Promise.resolve(false);
  return api().catch((error: unknown) => {
    console.error("Failed to read the window maximize state:", error);
    return false;
  });
}

/** 창 최대화 상태 변화를 구독한다. */
export function onAppWindowMaximizeChange(callback: (maximized: boolean) => void) {
  const api = window.electronApp?.onWindowMaximizeChange;
  if (!api) return () => {};
  return api(callback);
}

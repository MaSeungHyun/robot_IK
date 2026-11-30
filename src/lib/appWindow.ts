import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { isCompanyId, type CompanyId } from "@/types/company";

/** 헤더 배경(--color-bg-primary)과 같은 기본 타이틀바 색 */
const TITLE_BAR_COLOR = "#1b1c1f";

/** 헤더 아이콘·글자(--color-text-primary)와 같은 윈도우 버튼 심볼 색 */
const TITLE_BAR_SYMBOL_COLOR = "#f0f0f0";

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
  /** 로그인 창에서 선택한 회사로 시뮬레이터 창을 연다 */
  openWorkspace?: (companyId: CompanyId) => Promise<void>;
  /** 시뮬레이터 창을 닫고 로그인 창으로 돌아간다 */
  switchCompany?: () => Promise<void>;
  /** 시뮬레이터 창의 회사 id를 시작 시점에 동기적으로 읽는다 */
  getCompanyId?: () => CompanyId | null;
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

  const styles = getComputedStyle(document.documentElement);
  const color = cssColorToHex(styles.getPropertyValue("--color-bg-primary") || TITLE_BAR_COLOR, TITLE_BAR_COLOR);
  const symbolColor = cssColorToHex(styles.getPropertyValue("--color-text-primary") || TITLE_BAR_SYMBOL_COLOR, TITLE_BAR_SYMBOL_COLOR);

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

/** 시뮬레이션이 재생 중이면 OS 절전을 막는다. 웹이거나 preload가 없으면 아무 것도 하지 않는다. */
export function setSimulationPowerSave(enabled: boolean) {
  window.electronApp?.setSimulationPowerSave?.(enabled);
}

/** preload가 알고 있는 회사 id. 쿼리가 없을 때 스토어 초기화에 쓴다 */
export function readPreloadCompanyId(): CompanyId | null {
  const value = window.electronApp?.getCompanyId?.();
  return isCompanyId(value) ? value : null;
}

/** 로그인 창에서 시뮬레이터 창을 연다. Electron API가 없으면 false */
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

  void api().catch((error: unknown) => {
    console.error("Failed to switch the company window:", error);
  });
  return true;
}

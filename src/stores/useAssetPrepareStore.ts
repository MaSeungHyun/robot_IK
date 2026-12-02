import { create } from "zustand";
import { isServerApiAvailable } from "@/domain/server/serverClient";
import { readPendingProjectPath } from "@/lib/appWindow";
import { isElectronEditorWindow } from "@/lib/isElectron";
import type { ServerAssetPrepareProgress } from "@/types/server";

/** 시작 시 프로젝트 에셋 준비가 이 값보다 오래 걸리면 스플래시를 붙잡지 않고 편집기를 연다 (ms) */
export const ASSET_PREPARE_WATCHDOG_MS = 90_000;

interface AssetPrepareState {
  /** 프로젝트를 여는 동안 서버 에셋을 확인·다운로드하는 중 (스플래시가 편집기를 띄우기 전에 기다린다) */
  preparing: boolean;
  /** 스플래시에 보여 줄 단계 문구와 세부 문구. 비어 있으면 기본 로딩 문구 */
  label: string;
  detail: string;
  /** 0~100 */
  percent: number;
  begin: () => void;
  progress: (progress: ServerAssetPrepareProgress) => void;
  finish: () => void;
}

function megabytes(bytes: number) {
  return (bytes / (1024 * 1024)).toFixed(1);
}

/**
 * 일렉트론 편집기 창이 프로젝트를 받아 시작하고 서버 API 가 있으면 처음부터 준비 중으로 둔다.
 * 그래야 첫 렌더 사이에 스플래시가 "완료"로 넘어가 편집기를 먼저 띄우지 않는다. 그 외(웹·매니저 창)는 건너뛴다.
 */
function startsPreparing() {
  return isElectronEditorWindow() && isServerApiAvailable() && Boolean(readPendingProjectPath());
}

export const useAssetPrepareStore = create<AssetPrepareState>((set) => ({
  preparing: startsPreparing(),
  label: "",
  detail: "",
  percent: 0,
  begin: () => set({ preparing: true, label: "에셋 확인 중", detail: "", percent: 0 }),
  progress: (progress) => {
    if (progress.phase === "done") return;
    const total = Math.max(1, progress.total);
    if (progress.phase === "check") {
      set({
        preparing: true,
        label: `에셋 확인 중 (${progress.index}/${total})`,
        detail: progress.id ?? "",
        percent: Math.min(30, (progress.index / total) * 30),
      });
      return;
    }
    const part = progress.bytes && progress.bytes > 0 ? Math.min(1, (progress.received ?? 0) / progress.bytes) : 0;
    const size =
      progress.bytes && progress.bytes > 0 ? ` · ${megabytes(progress.received ?? 0)}/${megabytes(progress.bytes)} MB` : "";
    set({
      preparing: true,
      label: `에셋 받는 중 (${progress.index}/${total})`,
      detail: `${progress.name ?? progress.id ?? ""}${size}`,
      percent: 30 + ((progress.index - 1 + part) / total) * 70,
    });
  },
  finish: () => set({ preparing: false, label: "", detail: "", percent: 100 }),
}));

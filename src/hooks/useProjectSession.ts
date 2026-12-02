import { useEffect } from "react";
import { onAppWindowCloseRequested, readPendingProjectPath } from "@/lib/appWindow";
import { isElectronEditorWindow } from "@/lib/isElectron";
import { useAssetPrepareStore } from "@/stores/useAssetPrepareStore";
import { useCompanyStore } from "@/stores/useCompanyStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useSceneStore } from "@/stores/useSceneStore";
import { useViewportSettingsStore, WORLD_KEYS } from "@/stores/useViewportSettingsStore";

/** 편집기 창이 시작 시 받은 프로젝트를 이미 열었는지 */
let pendingProjectOpened = false;

/** Electron 프로젝트 세션: 첫 로드 시 마이그레이션·목록, 편집 시 dirty 표시, 창 닫기 확인 */
export function useProjectSession() {
  const available = useProjectStore((state) => state.available);
  const bootstrap = useProjectStore((state) => state.bootstrap);
  const companyId = useCompanyStore((state) => state.companyId);
  const currentPath = useProjectStore((state) => state.current?.path ?? null);
  const browsing = useProjectStore((state) => state.browsing);

  useEffect(() => {
    if (!available || !companyId) return;
    void (async () => {
      // 편집기 창은 프로젝트 열기를 먼저 한다. 마이그레이션·목록 읽기(디스크 동기 I/O)가 장면 로딩 앞을 막지 않게
      // (StrictMode 의 이중 effect 에서도 프로젝트는 한 번만 연다)
      if (isElectronEditorWindow() && !pendingProjectOpened) {
        pendingProjectOpened = true;
        const pending = readPendingProjectPath();
        try {
          if (pending) await useProjectStore.getState().openProject(pending, { inPlace: true });
        } finally {
          // 서버 에셋 준비 중에는 스플래시가 편집기를 띄우지 않는다. 어떤 결과든 여기서 풀어 준다
          useAssetPrepareStore.getState().finish();
        }
      }
      await bootstrap();
    })();
  }, [available, companyId, bootstrap]);

  useEffect(() => {
    if (!currentPath || browsing) return;
    useProjectStore.getState().setDirty(false);
    let armed = false;
    const timer = window.setTimeout(() => {
      armed = true;
    }, 800);
    const unsub = useSceneStore.subscribe((state, prev) => {
      if (!armed) return;
      if (state.objects === prev.objects && state.settings === prev.settings && state.links === prev.links && state.props === prev.props) return;
      if (useProjectStore.getState().browsing) return;
      useProjectStore.getState().setDirty(true);
    });
    // 월드 설정(조명·HDR·배경)도 프로젝트에 저장되므로 바뀌면 저장 필요로 표시한다.
    const unsubWorld = useViewportSettingsStore.subscribe((state, prev) => {
      if (!armed || useProjectStore.getState().browsing) return;
      if (WORLD_KEYS.some((key) => state[key] !== prev[key])) useProjectStore.getState().setDirty(true);
    });
    return () => {
      window.clearTimeout(timer);
      unsub();
      unsubWorld();
    };
  }, [currentPath, browsing]);

  useEffect(() => {
    return onAppWindowCloseRequested((reason) => {
      useProjectStore.getState().requestLeave(reason === "close" ? "closeWindow" : "quit");
    });
  }, []);
}

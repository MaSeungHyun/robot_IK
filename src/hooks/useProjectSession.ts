import { useEffect } from "react";
import { onAppWindowCloseRequested, readPendingProjectPath } from "@/lib/appWindow";
import { isElectronEditorWindow } from "@/lib/isElectron";
import { useCompanyStore } from "@/stores/useCompanyStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useSceneStore } from "@/stores/useSceneStore";

/** Electron 프로젝트 세션: 첫 로드 시 마이그레이션·목록, 편집 시 dirty 표시, 창 닫기 확인 */
export function useProjectSession() {
  const available = useProjectStore((state) => state.available);
  const bootstrap = useProjectStore((state) => state.bootstrap);
  const companyId = useCompanyStore((state) => state.companyId);
  const currentPath = useProjectStore((state) => state.current?.path ?? null);
  const browsing = useProjectStore((state) => state.browsing);

  useEffect(() => {
    if (!available || !companyId) return;
    let cancelled = false;
    void (async () => {
      await bootstrap();
      if (cancelled || !isElectronEditorWindow()) return;
      const pending = readPendingProjectPath();
      if (pending) await useProjectStore.getState().openProject(pending);
    })();
    return () => {
      cancelled = true;
    };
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
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, [currentPath, browsing]);

  useEffect(() => {
    return onAppWindowCloseRequested((reason) => {
      useProjectStore.getState().requestLeave(reason === "close" ? "closeWindow" : "quit");
    });
  }, []);
}

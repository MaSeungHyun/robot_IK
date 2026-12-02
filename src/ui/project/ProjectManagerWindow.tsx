import { useEffect } from "react";
import AppTitleBar from "@/ui/project/AppTitleBar";
import ProjectBrowser from "@/ui/project/ProjectBrowser";
import ProjectCreateHost from "@/ui/project/ProjectCreateHost";
import { useProjectSession } from "@/hooks/useProjectSession";
import { useNativeWindowTitle } from "@/hooks/useNativeWindowTitle";
import { useCompanyStore } from "@/stores/useCompanyStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { revealAppWindow, syncTitleBarOverlay } from "@/lib/appWindow";
import { isElectron } from "@/lib/isElectron";

/** 일렉트론 프로젝트 매니저 전용 창(?window=manager). 3D 씬을 올리지 않는다. */
export default function ProjectManagerWindow() {
  useProjectSession();
  useNativeWindowTitle();
  const companyId = useCompanyStore((state) => state.companyId);

  useEffect(() => {
    if (isElectron()) syncTitleBarOverlay();
  }, []);

  // 편집기 창에서 저장·이름 변경한 결과(썸네일, 수정 시간)를 창으로 돌아올 때 반영한다.
  useEffect(() => {
    const refresh = () => void useProjectStore.getState().refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  useEffect(() => {
    if (isElectron() && companyId) revealAppWindow();
  }, [companyId]);

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#0a0b0d] text-text-primary">
      <AppTitleBar />
      {companyId && <ProjectBrowser />}
      {companyId && <ProjectCreateHost />}
    </div>
  );
}

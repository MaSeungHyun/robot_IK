import Hud from "@/ui/Hud/index";
import Viewport from "@/viewport/index";
import StartupOverlay from "@/ui/Hud/StartupOverlay";
import CompanyLoginGate from "@/ui/Auth/CompanyLoginGate";
import ProjectBrowser from "@/ui/project/ProjectBrowser";
import ProjectCreateHost from "@/ui/project/ProjectCreateHost";
import AppTitleBar from "@/ui/project/AppTitleBar";
import { useProjectSession } from "@/hooks/useProjectSession";
import { useProjectShortcuts } from "@/hooks/useProjectShortcuts";
import { useNativeWindowTitle } from "@/hooks/useNativeWindowTitle";
import { useCompanyStore } from "@/stores/useCompanyStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { isElectron } from "@/lib/isElectron";

function App() {
  useProjectSession();
  useProjectShortcuts();
  useNativeWindowTitle();
  const companyId = useCompanyStore((state) => state.companyId);
  const available = useProjectStore((state) => state.available);
  const browsing = useProjectStore((state) => state.browsing);

  return (
    <main
      aria-label="시뮬레이션 작업 영역"
      className="relative h-dvh w-full min-w-0 overflow-hidden bg-slate-950 text-white"
    >
      {isElectron() && <AppTitleBar />}
      <Viewport />
      <Hud />
      <CompanyLoginGate />
      {available && companyId && browsing && !isElectron() && <ProjectBrowser />}
      {available && companyId && <ProjectCreateHost />}
      <StartupOverlay />
    </main>
  );
}

export default App;

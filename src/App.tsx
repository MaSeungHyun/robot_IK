import Hud from "@/ui/Hud/index";
import Viewport from "@/viewport/index";
import StartupOverlay from "@/ui/Hud/StartupOverlay";
import CompanyLoginGate from "@/ui/Auth/CompanyLoginGate";

function App() {
  return (
    <main
      aria-label="시뮬레이션 작업 영역"
      className="relative h-dvh w-full min-w-0 overflow-hidden bg-slate-950 text-white"
    >
      <Viewport />
      <Hud />
      <CompanyLoginGate />
      <StartupOverlay />
    </main>
  );
}

export default App;

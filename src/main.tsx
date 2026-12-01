import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { isElectronLoginWindow, isElectronManagerWindow, isElectronSplashWindow } from "@/lib/isElectron";
import "./index.css";

const root = createRoot(document.getElementById("root")!);

// 일렉트론 스플래시·로그인 창이면 해당 화면만 불러온다. 3D 본 화면 번들을 기다리지 않게
if (isElectronSplashWindow()) {
  void import("@/ui/SplashScreen").then(({ default: SplashScreen }) =>
    root.render(
      <StrictMode>
        <SplashScreen />
      </StrictMode>,
    ),
  );
} else if (isElectronLoginWindow()) {
  void import("@/ui/Auth/CompanyLoginWindow").then(({ default: CompanyLoginWindow }) =>
    root.render(
      <StrictMode>
        <CompanyLoginWindow />
      </StrictMode>,
    ),
  );
} else if (isElectronManagerWindow()) {
  void import("@/ui/project/ProjectManagerWindow").then(({ default: ProjectManagerWindow }) =>
    root.render(
      <StrictMode>
        <ProjectManagerWindow />
      </StrictMode>,
    ),
  );
} else {
  void import("./App.tsx").then(({ default: App }) =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  );
}

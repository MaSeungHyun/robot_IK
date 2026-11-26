import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { isElectron } from "@/lib/isElectron";
import "./index.css";

const root = createRoot(document.getElementById("root")!);

// 일렉트론 스플래시 창이면 스플래시만 불러온다. 스플래시가 three.js 등 본 화면 번들을 기다리지 않게
const splash = isElectron() && new URLSearchParams(window.location.search).has("splash");

if (splash) {
  void import("@/ui/SplashScreen").then(({ default: SplashScreen }) =>
    root.render(
      <StrictMode>
        <SplashScreen />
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

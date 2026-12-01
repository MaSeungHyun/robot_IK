import { useEffect } from "react";
import CompanyLoginGate from "@/ui/Auth/CompanyLoginGate";
import { isMacAppWindow, syncTitleBarOverlay } from "@/lib/appWindow";
import { isElectron } from "@/lib/isElectron";
import { cn } from "@/lib/style";
import logo from "@/assets/images/logo_grapicar@2x.png";

/** 일렉트론 로그인 전용 창(?window=login). 3D 씬을 올리지 않는다 */
export default function CompanyLoginWindow() {
  const electron = isElectron();
  const mac = electron && isMacAppWindow();

  useEffect(() => {
    if (electron) syncTitleBarOverlay();
  }, [electron]);

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-bg-primary text-text-primary">
      <header
        aria-label="애플리케이션 헤더"
        className={cn(
          "pointer-events-auto relative flex w-full shrink-0 items-center border-b border-brand-primary/10 text-sm font-semibold tracking-wide text-text-primary",
          electron
            ? cn("electron-window-header bg-bg-primary", mac && "electron-window-header-mac")
            : "h-10 px-2 bg-bg-primary",
        )}
      >
        <img src={logo} alt="Grapicar Twin Studio" className="h-6" />
      </header>
      <div className="relative min-h-0 flex-1">
        <CompanyLoginGate layout="page" />
      </div>
    </div>
  );
}

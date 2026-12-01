import { useEffect } from "react";
import logo from "@/assets/images/logo_grapicar@2x.png";
import { cn } from "@/lib/style";
import { isElectron } from "@/lib/isElectron";
import { isMacAppWindow, syncTitleBarOverlay } from "@/lib/appWindow";
import { UNSAVED_STATUS_LABEL } from "@/hooks/useNativeWindowTitle";
import { useProjectStore } from "@/stores/useProjectStore";
import AppMenubar from "@/ui/project/AppMenubar";

/** Bridge 스타일 커스텀 타이틀바. 로고 옆에 메뉴, 에디터에서는 가운데에 프로젝트 이름. */
export default function AppTitleBar() {
  const electron = isElectron();
  const mac = electron && isMacAppWindow();
  const browsing = useProjectStore((state) => state.browsing);
  const projectName = useProjectStore((state) => state.current?.name);
  const dirty = useProjectStore((state) => state.dirty);
  const title = !browsing && projectName ? projectName : undefined;

  useEffect(() => {
    if (electron) syncTitleBarOverlay();
  }, [electron]);

  if (!electron) return null;

  return (
    <header
      aria-label="애플리케이션 타이틀바"
      className={cn(
        "electron-window-header pointer-events-auto absolute inset-x-0 top-0 z-[460] flex items-center text-text-primary",
        mac && "electron-window-header-mac",
      )}
    >
      <div className="relative flex min-h-0 min-w-0 flex-1 items-center">
        <div className="titlebar-no-drag relative z-20 flex min-w-0 items-center gap-1.5 pr-1">
          <img
            src={logo}
            alt="Factory Simulator"
            className="relative h-6 max-h-[calc(var(--titlebar-height)-6px)] w-auto object-contain object-left"
          />
          <AppMenubar />
        </div>
        {title ? (
          <span className="pointer-events-none absolute inset-y-0 left-1/2 z-0 flex w-[40%] max-w-[40%] -translate-x-1/2 items-center justify-center">
            <span className="max-w-full truncate text-center text-xs text-text-primary">
              {title}
              {dirty ? <span className="text-text-secondary"> - {UNSAVED_STATUS_LABEL}</span> : null}
            </span>
          </span>
        ) : null}
      </div>
    </header>
  );
}

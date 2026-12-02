import Icon from "@/components/Icon";
import PlaybackControls from "@/ui/Header/PlaybackControls";
import InspectorTabs from "@/ui/Header/InspectorTabs";
import SettingsMenu from "@/ui/Header/SettingsMenu";
import Box from "@/components/Box";
import ConnectionStatus from "@/ui/Header/ConnectionStatus";
import ViewToggles from "@/ui/Header/ViewToggles";
import WorldMenu from "@/ui/Header/WorldMenu";
import AutoLayoutToggle from "@/ui/Header/AutoLayoutToggle";
import WalkModeButton from "@/viewport/walk/WalkModeButton";
import logo from "@/assets/images/logo_grapicar@2x.png";
import { cn } from "@/lib/style";
import { isElectron } from "@/lib/isElectron";
import { switchCompanyWindow, syncTitleBarOverlay } from "@/lib/appWindow";
import { useEffect } from "react";
import { useCompanyStore } from "@/stores/useCompanyStore";

export default function Header() {
  const electron = isElectron();

  useEffect(() => {
    if (electron) syncTitleBarOverlay();
  }, [electron]);

  return (
    <header
      aria-label={electron ? "편집 도구 모음" : "애플리케이션 헤더"}
      className={cn(
        "pointer-events-auto relative grid w-full shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-brand-primary/10 text-text-primary",
        electron
          ? "h-10 px-2 bg-bg-primary"
          : "h-10 px-2 max-lg:h-auto max-lg:min-h-10 max-lg:grid-cols-2 max-lg:py-2 bg-bg-primary/85 backdrop-blur-sm",
      )}
    >
      {electron ? <div /> : <Logo />}
      <div className="flex min-w-0 flex-nowrap items-center justify-center">
        <PlaybackControls />
      </div>
      <div
        className={cn(
          "flex min-w-0 flex-nowrap items-center justify-end gap-2",
          !electron && "max-lg:col-span-2",
        )}
      >
        <ConnectionStatus />
        <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-white/10" />
        <AutoLayoutToggle />
        <WorldMenu />
        <InspectorTabs />
        <ViewToggles />
        <WalkModeButton />
        <SettingsMenu />
      </div>
    </header>
  );
}

function Logo() {
  const electron = isElectron();
  const catalog = useCompanyStore((state) => state.catalog);

  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Box className="size-8 shrink-0 bg-brand-primary/20">
        <Icon
          icon="Box"
          aria-hidden="true"
          className="size-5.5 text-brand-primary"
        />
      </Box>
      <div className="flex min-w-0 items-center gap-2">
        <p className="min-w-0 truncate text-sm font-semibold tracking-wide">
          <img
            src={logo}
            alt="Factory Simulator"
            className={cn(
              "relative -left-3 h-8",
              electron && "max-h-[calc(var(--titlebar-height)-4px)] object-contain object-left",
            )}
          />
        </p>
      </div>
      {catalog ? <CompanySession /> : null}
    </div>
  );
}

function CompanySession() {
  const catalog = useCompanyStore((state) => state.catalog);
  const clearCompany = useCompanyStore((state) => state.clearCompany);
  if (!catalog) return null;

  const handleSwitch = () => {
    if (switchCompanyWindow()) return;
    clearCompany();
  };

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span aria-hidden className="h-4 w-px shrink-0 bg-white/10" />
      <button
        type="button"
        onClick={handleSwitch}
        className="shrink-0 rounded-md px-1.5 py-0.5 text-xs text-text-secondary outline-none transition hover:bg-white/10 hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand-primary"
      >
        전환
      </button>
    </div>
  );
}

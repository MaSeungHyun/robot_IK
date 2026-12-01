import Icon from "@/components/Icon";
import PlaybackControls from "@/ui/Header/PlaybackControls";
import InspectorTabs from "@/ui/Header/InspectorTabs";
import SettingsMenu from "@/ui/Header/SettingsMenu";
import Box from "@/components/Box";
import ConnectionStatus from "@/ui/Header/ConnectionStatus";
import ViewToggles from "@/ui/Header/ViewToggles";
import AutoLayoutToggle from "@/ui/Header/AutoLayoutToggle";
import WalkModeButton from "@/viewport/walk/WalkModeButton";
import logo from "@/assets/images/logo_grapicar@2x.png";
import { CompanyLogo } from "@/components/icons/companyLogos";
import { cn } from "@/lib/style";
import { isElectron } from "@/lib/isElectron";
import { isMacAppWindow, switchCompanyWindow, syncTitleBarOverlay } from "@/lib/appWindow";
import { useEffect } from "react";
import { useCompanyStore } from "@/stores/useCompanyStore";
import type { CompanyCatalog } from "@/types/company";

export default function Header() {
  const electron = isElectron();
  const mac = electron && isMacAppWindow();

  useEffect(() => {
    if (electron) syncTitleBarOverlay();
  }, [electron]);

  return (
    <header
      aria-label="애플리케이션 헤더"
      className={cn(
        "pointer-events-auto relative grid w-full shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-brand-primary/10 text-text-primary",
        electron
          ? cn("electron-window-header bg-bg-primary", mac && "electron-window-header-mac")
          : "h-10 px-2 max-lg:h-auto max-lg:min-h-10 max-lg:grid-cols-2 max-lg:py-2 bg-bg-primary/85 backdrop-blur-sm",
      )}
    >
      <Logo />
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
  const showCompanyMark = catalog != null && catalog.id !== "grapicar";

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
            alt="Grapicar Twin Studio"
            className={cn(
              "relative -left-3 h-8",
              electron && "max-h-[calc(var(--titlebar-height)-4px)] object-contain object-left",
            )}
          />
        </p>
        {showCompanyMark && (
          <div className="relative -left-3 flex min-w-0 items-center gap-2">
            <span aria-hidden className="h-4 w-px shrink-0 bg-white/25" />
            <CompanyMark catalog={catalog} electron={electron} />
          </div>
        )}
      </div>
      <CompanySession />
    </div>
  );
}

function CompanyMark({
  catalog,
  electron,
}: {
  catalog: CompanyCatalog;
  electron: boolean;
}) {
  const markClass = cn(
    "h-7 w-auto shrink-0 object-contain object-left",
    electron && "max-h-[calc(var(--titlebar-height)-10px)]",
  );

  // 전용 로고는 로그인 화면과 같은 CompanyLogo 에셋을 쓴다.
  if (catalog.id === "hyundai-wia") {
    return <CompanyLogo companyId={catalog.id} className={markClass} />;
  }

  return (
    <span className={cn("min-w-0 truncate text-[13px] font-semibold tracking-wide text-text-primary", markClass)}>
      {catalog.name}
    </span>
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

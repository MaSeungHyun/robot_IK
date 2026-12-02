import { useEffect, type MouseEvent } from "react";
import AppSymbol from "@/components/AppSymbol";
import { isMacAppWindow, isWindowsAppWindow, syncTitleBarOverlay, toggleMaximizeAppWindow } from "@/lib/appWindow";
import { isElectron } from "@/lib/isElectron";
import { cn } from "@/lib/style";
import AutoLayoutToggle from "@/ui/Header/AutoLayoutToggle";
import ConnectionStatus from "@/ui/Header/ConnectionStatus";
import InspectorTabs from "@/ui/Header/InspectorTabs";
import PlaybackButtons from "@/ui/Header/PlaybackButtons";
import SettingsMenu from "@/ui/Header/SettingsMenu";
import SimulationClock from "@/ui/Header/SimulationClock";
import ViewToggles from "@/ui/Header/ViewToggles";
import WorldMenu from "@/ui/Header/WorldMenu";
import PlaybackSpeedSelect from "@/ui/Hud/simulation/PlaybackSpeedSelect";
import AppMenubar from "@/ui/project/AppMenubar";
import WindowControls from "@/ui/project/WindowControls";
import WalkModeButton from "@/viewport/walk/WalkModeButton";

/**
 * 편집기 헤더. 일렉트론에서는 타이틀바(로고·메뉴·드래그·창 버튼) 역할까지 한다.
 * 헤더 자체는 -webkit-app-region: drag 이고, 버튼·메뉴·입력만 no-drag 다.
 * 스트레칭 컬럼 래퍼에 no-drag 를 걸면 빈 곳이 막혀 드래그·더블클릭 최대화가 안 된다.
 */
export default function EditorAppToolbar() {
  const electron = isElectron();
  const mac = electron && isMacAppWindow();
  const windows = electron && isWindowsAppWindow();

  useEffect(() => {
    if (electron) syncTitleBarOverlay();
  }, [electron]);

  const onHeaderDoubleClick = (event: MouseEvent<HTMLElement>) => {
    // drag 영역은 렌더러로 이벤트가 오지 않는다. 네이티브 캡션 더블클릭이 기본 경로고,
    // titleBarStyle: hidden 등에서 그게 빠지거나 이벤트가 새는 no-drag 빈 칸을 보조로 처리한다.
    if (!electron || event.defaultPrevented || event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element) || target.closest(".titlebar-no-drag")) return;
    // 설정·월드 팝업처럼 포털로 body 에 그려진 요소의 더블클릭도 React 트리를 따라 여기까지 올라온다. 헤더 DOM 밖이면 무시한다.
    if (!event.currentTarget.contains(target)) return;
    void toggleMaximizeAppWindow();
  };

  return (
    <header
      role="toolbar"
      aria-label="편집·실행 도구 모음"
      onDoubleClick={onHeaderDoubleClick}
      className={cn(
        "pointer-events-auto relative z-[455] grid h-10 w-full shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-brand-primary/20 bg-bg-primary px-2 text-text-primary",
        electron && "electron-editor-header",
        mac && "electron-window-header-mac",
        windows && "electron-window-header-win",
      )}
    >
      <div className="flex min-w-0 items-center">
        {electron ? (
          <div className="titlebar-no-drag flex min-w-0 items-center gap-1.5 pr-1">
            <AppSymbol className="ml-1 max-h-[calc(var(--editor-header-height)-8px)]" />
            <AppMenubar />
          </div>
        ) : null}
      </div>
      <div className="titlebar-no-drag flex min-w-0 flex-nowrap items-center justify-center gap-2">
        <PlaybackButtons />
        <PlaybackSpeedSelect />
        <SimulationClock />
        <ConnectionStatus />
      </div>
      <div className="flex h-full min-w-0 flex-nowrap items-center justify-end gap-2">
        <div className="titlebar-no-drag flex min-w-0 flex-nowrap items-center justify-end gap-2">
          <AutoLayoutToggle />
          <WorldMenu />
          <InspectorTabs />
          <ViewToggles />
          <WalkModeButton />
          <SettingsMenu />
        </div>
        <WindowControls />
      </div>
    </header>
  );
}

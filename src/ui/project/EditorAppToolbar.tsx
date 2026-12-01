import { cn } from "@/lib/style";
import ConnectionStatus from "@/ui/Header/ConnectionStatus";
import InspectorTabs from "@/ui/Header/InspectorTabs";
import PlaybackButtons from "@/ui/Header/PlaybackButtons";
import SettingsMenu from "@/ui/Header/SettingsMenu";
import ViewToggles from "@/ui/Header/ViewToggles";
import AutoLayoutToggle from "@/ui/Header/AutoLayoutToggle";
import SimulationClock from "@/ui/Header/SimulationClock";
import PlaybackSpeedSelect from "@/ui/Hud/simulation/PlaybackSpeedSelect";
import WalkModeButton from "@/viewport/walk/WalkModeButton";

/** 에디터 전용 타이틀바 아래 도구 모음 (~36px). 프로젝트 매니저에서는 쓰지 않는다. */
export default function EditorAppToolbar() {
  return (
    <div
      role="toolbar"
      aria-label="편집·실행 도구 모음"
      className={cn(
        "pointer-events-auto relative z-[455] grid h-9 w-full shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-brand-primary/20 bg-bg-primary px-2 text-text-primary",
      )}
    >
      <div />
      <div className="flex min-w-0 flex-nowrap items-center justify-center gap-2">
        <PlaybackButtons />
        <PlaybackSpeedSelect />
        <SimulationClock />
        <ConnectionStatus />
      </div>
      <div className="flex min-w-0 flex-nowrap items-center justify-end gap-2">
        <AutoLayoutToggle />
        <InspectorTabs />
        <ViewToggles />
        <WalkModeButton />
        <SettingsMenu />
      </div>
    </div>
  );
}

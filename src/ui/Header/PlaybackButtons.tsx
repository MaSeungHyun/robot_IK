import IconButton from "@/components/IconButton";
import { useSceneStore } from "@/stores/useSceneStore";
import { useSimulationStore } from "@/stores/useSimulationStore";
import { useTemplateLoadStore } from "@/stores/useTemplateLoadStore";
import { pause, play, stop } from "@/stores/actions/playback";
import { cn } from "@/lib/style";

/** Active: same treatment as PlaybackControls / the header logo box (brand tint). */
const ACCENT =
  "bg-brand-primary/20 text-brand-primary hover:bg-brand-primary/30 hover:text-brand-primary [&_svg]:fill-brand-primary";
const IDLE = "bg-white/[.06] text-text-primary/80 hover:bg-white/[.11] hover:text-text-primary";

/** 실행 / 일시정지 / 정지. 배속·시계는 포함하지 않는다. */
export default function PlaybackButtons() {
  const running = useSimulationStore((state) => state.running);
  const stopped = useSceneStore((state) => state.editing);
  const loading = useTemplateLoadStore((state) => state.active);

  return (
    <div className="flex items-center gap-1" role="group" aria-label="재생 제어">
      <IconButton
        icon="Play"
        label={loading ? "실행 (불러오는 중)" : "실행"}
        disabled={loading}
        active={running}
        aria-pressed={running}
        className={cn(running ? ACCENT : IDLE)}
        iconClassName="size-3.5 fill-current"
        onClick={() => {
          if (!running) play();
        }}
      />
      <IconButton
        icon="Pause"
        label="일시정지"
        active={!running && !stopped}
        aria-pressed={!running && !stopped}
        disabled={(!running && stopped) || (loading && !running)}
        className={cn(!running && !stopped ? ACCENT : IDLE)}
        iconClassName="size-3.5 fill-current"
        onClick={() => (running ? pause() : play())}
      />
      <IconButton
        icon="Square"
        label="정지 · 편집 모드"
        disabled={stopped}
        className={IDLE}
        iconClassName="size-3 fill-current"
        onClick={stop}
      />
    </div>
  );
}

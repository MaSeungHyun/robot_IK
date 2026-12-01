import PlaybackSpeedSelect from "@/ui/Hud/simulation/PlaybackSpeedSelect";
import SimulationClock from "@/ui/Header/SimulationClock";
import PlaybackButtons from "@/ui/Header/PlaybackButtons";

/** 웹 헤더용 재생 묶음: 실행 버튼 + 배속 + 시계. 버튼은 PlaybackButtons 를 재사용한다. */
export default function PlaybackControls() {
  return (
    <div className="flex items-center gap-4 max-lg:justify-end">
      <PlaybackButtons />
      <PlaybackSpeedSelect />
      <SimulationClock />
    </div>
  );
}

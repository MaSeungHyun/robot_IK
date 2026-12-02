import { SEGMENTED_WIDTH_CLASS } from "@/components/SegmentedControl";
import InfoTip from "@/components/InfoTip";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { SettingsRow } from "@/ui/Hud/simulation/SettingsSection";
import {
  SCENE_LIGHT_MAX,
  SCENE_LIGHT_MIN,
  SCENE_LIGHT_STEP,
} from "@/viewport/environment/sceneLightConfig";

export default function SceneLightSelect() {
  const intensity = useViewportSettingsStore((state) => state.sceneLight);
  const setIntensity = useViewportSettingsStore((state) => state.setSceneLight);

  return (
    <SettingsRow
      label="장면 조명"
      info={
        <InfoTip
          label="Scene Light 설명"
          title="Scene Light"
          text="장면 조명 강도를 선택합니다."
        />
      }
    >
      <div className={`flex ${SEGMENTED_WIDTH_CLASS} shrink-0 items-center gap-2`}>
        <span className="w-6 shrink-0 text-right text-[11px] tabular-nums text-text-secondary">
          {intensity === 0 ? "끔" : intensity}
        </span>
        <input
          type="range"
          min={SCENE_LIGHT_MIN}
          max={SCENE_LIGHT_MAX}
          step={SCENE_LIGHT_STEP}
          value={intensity}
          onChange={(event) => setIntensity(Number(event.target.value))}
          aria-label="장면 조명 강도"
          className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-white/10 accent-brand-primary"
        />
      </div>
    </SettingsRow>
  );
}

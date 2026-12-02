import RangeField from "@/components/RangeField";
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
      <RangeField
        label="장면 조명 강도"
        value={intensity}
        min={SCENE_LIGHT_MIN}
        max={SCENE_LIGHT_MAX}
        step={SCENE_LIGHT_STEP}
        hardMin={SCENE_LIGHT_MIN}
        hardMax={SCENE_LIGHT_MAX}
        onChange={setIntensity}
        format={(v) => (v === 0 ? "끔" : String(v))}
      />
    </SettingsRow>
  );
}

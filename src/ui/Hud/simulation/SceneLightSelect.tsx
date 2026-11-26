import Checkbox from "@/components/Checkbox";
import InfoTip from "@/components/InfoTip";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { SettingsRow } from "@/ui/Hud/simulation/SettingsSection";

export default function SceneLightSelect() {
  const enabled = useViewportSettingsStore((state) => state.sceneLight);
  const setEnabled = useViewportSettingsStore((state) => state.setSceneLight);
  return (
    <SettingsRow
      label="장면 조명"
      info={<InfoTip label="Scene Light 설명" title="Scene Light" text="Blender의 Scene Light처럼 앰비언트와 부드러운 반구광을 켜 씬 전체를 균일하고 분명하게 밝힙니다. 공장 조명 프리셋과 별개로 동작하며, 시뮬레이션 결과에는 영향이 없습니다." />}
    >
      <Checkbox label="장면 조명" checked={enabled} onCheckedChange={setEnabled} />
    </SettingsRow>
  );
}

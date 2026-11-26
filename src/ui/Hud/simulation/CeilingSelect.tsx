import Checkbox from "@/components/Checkbox";
import InfoTip from "@/components/InfoTip";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { SettingsRow } from "@/ui/Hud/simulation/SettingsSection";

export default function CeilingSelect() {
  const ceiling = useViewportSettingsStore((state) => state.ceiling);
  const setCeiling = useViewportSettingsStore((state) => state.setCeiling);
  return (
    <SettingsRow label="천장" info={<InfoTip label="천장 설명" text="천장 메시 표시 여부입니다. 위에서 내려다보며 배치할 때는 끄세요. 시뮬레이션 결과에는 영향이 없습니다." />}>
      <Checkbox label="천장" checked={ceiling} onCheckedChange={setCeiling} />
    </SettingsRow>
  );
}

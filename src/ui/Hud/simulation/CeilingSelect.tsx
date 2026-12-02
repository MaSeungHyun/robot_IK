import Checkbox from "@/components/Checkbox";
import InfoTip from "@/components/InfoTip";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { SettingsRow } from "@/ui/Hud/simulation/SettingsSection";

export default function CeilingSelect() {
  const ceiling = useViewportSettingsStore((state) => state.ceiling);
  const setCeiling = useViewportSettingsStore((state) => state.setCeiling);
  return (
    <SettingsRow label="천장" info={<InfoTip label="천장 설명" text="천장 메시 표시 여부를 선택합니다." />}>
      <Checkbox label="천장" checked={ceiling} onCheckedChange={setCeiling} />
    </SettingsRow>
  );
}

import Checkbox from "@/components/Checkbox";
import InfoTip from "@/components/InfoTip";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { SettingsRow } from "@/ui/Hud/simulation/SettingsSection";

export default function LoadAnimationSelect() {
  const enabled = useViewportSettingsStore((state) => state.loadAnimation);
  const setEnabled = useViewportSettingsStore((state) => state.setLoadAnimation);
  return (
    <SettingsRow label="로딩 애니메이션" info={<InfoTip label="로딩 애니메이션 설명" text="로딩 애니메이션 효과를 선택합니다." />}>
      <Checkbox label="로딩 애니메이션" checked={enabled} onCheckedChange={setEnabled} />
    </SettingsRow>
  );
}

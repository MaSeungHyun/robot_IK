import Checkbox from "@/components/Checkbox";
import InfoTip from "@/components/InfoTip";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { SettingsRow } from "@/ui/Hud/simulation/SettingsSection";

export default function LoadAnimationSelect() {
  const enabled = useViewportSettingsStore((state) => state.loadAnimation);
  const setEnabled = useViewportSettingsStore((state) => state.setLoadAnimation);
  return (
    <SettingsRow label="로딩 애니메이션" info={<InfoTip label="로딩 애니메이션 설명" text="템플릿을 불러올 때 구조물 → 컨베이어 → 설비 → 랙 → 팔레트 순서로 나눠서 드롭인 효과와 함께 보여줍니다. 끄면 효과 없이 바로 나타납니다(구성은 똑같이 프레임 단위로 나눠 처리). 로딩이 끝날 때까지 실행은 잠깁니다." />}>
      <Checkbox label="로딩 애니메이션" checked={enabled} onCheckedChange={setEnabled} />
    </SettingsRow>
  );
}

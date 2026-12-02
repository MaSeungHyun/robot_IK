import InfoTip from "@/components/InfoTip";
import SegmentedControl from "@/components/SegmentedControl";
import { useViewportSettingsStore, type ShadowQuality } from "@/stores/useViewportSettingsStore";
import { SettingsRow } from "@/ui/Hud/simulation/SettingsSection";

const OPTIONS: readonly { value: ShadowQuality; label: string }[] = [
  { value: "off", label: "끄기" },
  { value: "low", label: "낮음" },
  { value: "high", label: "높음" },
];

export default function ShadowQualitySelect() {
  const quality = useViewportSettingsStore((state) => state.shadowQuality);
  const setQuality = useViewportSettingsStore((state) => state.setShadowQuality);
  return (
    <SettingsRow label="그림자 품질" info={<InfoTip label="그림자 품질 설명" text="그림자 품질을 선택합니다." />}>
      <SegmentedControl label="그림자 품질" value={quality} options={OPTIONS} onValueChange={setQuality} />
    </SettingsRow>
  );
}

import Checkbox from "@/components/Checkbox";
import InfoTip from "@/components/InfoTip";
import { useSceneStore } from "@/stores/useSceneStore";
import { SettingsRow } from "@/ui/Hud/simulation/SettingsSection";

/** Global "자동 연결" (saved with the layout/template); editable in edit mode only. */
export default function AutoConnectSelect() {
  const autoConnect = useSceneStore((state) => state.autoConnect);
  const editing = useSceneStore((state) => state.editing);
  const setAutoConnect = useSceneStore((state) => state.setAutoConnect);
  return (
    <SettingsRow label="자동 연결" info={<InfoTip label="자동 연결 설명" text="설비 근처에 있는 설비를 자동으로 연결합니다." />}>
      <Checkbox label="자동 연결" checked={autoConnect} disabled={!editing} onCheckedChange={setAutoConnect} />
    </SettingsRow>
  );
}

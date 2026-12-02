import NumberField from "@/components/NumberField";
import {
  conveyorLengthLimits,
  snapBeltLength,
  straightLength,
} from "@/domain/conveyor/conveyorLayout";
import { useConveyorLengthPreview } from "@/stores/conveyorLengthPreview";
import { useSceneStore } from "@/stores/useSceneStore";
import SettingRow from "@/ui/Hud/equipment/details/_components/SettingRow";
import { DETAIL_INPUT_CLASS_NAME } from "@/ui/Hud/equipment/details/styles";

/** 직선 컨베이어 길이 (설비의 conveyorLength, 1 m 단위). */
export default function ConveyorLengthSetting({ id }: { id: string }) {
  const editing = useSceneStore((state) => state.editing);
  const object = useSceneStore((state) =>
    state.objects.find((o) => o.id === id),
  );
  const role = useSceneStore((state) => state.settings[id]?.conveyorRole);
  const stored = object
    ? (object.conveyorLength ?? straightLength(object, role))
    : 0;
  const preview = useConveyorLengthPreview(id);
  const length = preview ?? stored;
  const limits = conveyorLengthLimits(role);
  const update = useSceneStore((state) => state.updateConveyorLength);
  return (
    <SettingRow>
      <NumberField
        className="min-w-0 flex-1"
        inputClassName={DETAIL_INPUT_CLASS_NAME}
        label="길이"
        unit="m"
        value={length}
        min={limits.minLength}
        max={limits.maxLength}
        integer
        decimals={0}
        disabled={!editing}
        info="길이는 1 m 단위로 맞춥니다. 뷰포트에서 끝단 핸들을 드래그해도 바꿀 수 있습니다. 입출고는 양 끝단을 유지한 채 가운데를 이어 붙이고, 그 외 받은 모델은 길이 방향으로 늘이거나 줄입니다."
        onCommit={(value) => update(id, snapBeltLength(value, role))}
      />
    </SettingRow>
  );
}

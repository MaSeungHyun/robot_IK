import NumberField from "@/components/NumberField";
import { RAIL_IN_OUT_CONVEYOR } from "@/constants/railInOutConveyor";
import { useConveyorLengthPreview } from "@/stores/conveyorLengthPreview";
import { useSceneStore } from "@/stores/useSceneStore";

/** 입하/출고 컨베이어 길이 (설비의 conveyorLength, 1 m 단위). */
export default function ConveyorLengthSetting({ id }: { id: string }) {
  const editing = useSceneStore((state) => state.editing);
  const stored = useSceneStore((state) => state.objects.find((o) => o.id === id)?.conveyorLength ?? RAIL_IN_OUT_CONVEYOR.defaultLength);
  const preview = useConveyorLengthPreview(id);
  const length = preview ?? stored;
  const update = useSceneStore((state) => state.updateConveyorLength);
  return (
    <NumberField
      label="길이"
      unit="m"
      value={length}
      min={RAIL_IN_OUT_CONVEYOR.minLength}
      max={RAIL_IN_OUT_CONVEYOR.maxLength}
      integer
      decimals={0}
      disabled={!editing}
      info="rail_in_out.glb 양 끝단 프레임은 그대로 두고, 가운데 구간을 이어 붙여 1 m 단위로 맞춥니다. 뷰포트에서 끝단 핸들을 드래그해도 길이를 바꿀 수 있습니다."
      onCommit={(value) => update(id, value)}
    />
  );
}

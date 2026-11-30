import NumberField from "@/components/NumberField";
import { CRANE_CONVEYOR } from "@/constants/craneConveyor";
import { useSceneStore } from "@/stores/useSceneStore";

/** 크레인 입·출고 컨베이어 길이 (설비의 conveyorLength, 0.1 m 단위). */
export default function ConveyorLengthSetting({ id }: { id: string }) {
  const editing = useSceneStore((state) => state.editing);
  const length = useSceneStore((state) => state.objects.find((o) => o.id === id)?.conveyorLength ?? CRANE_CONVEYOR.defaultLength);
  const update = useSceneStore((state) => state.updateConveyorLength);
  return (
    <NumberField
      label="길이"
      unit="m"
      value={length}
      min={CRANE_CONVEYOR.minLength}
      max={CRANE_CONVEYOR.maxLength}
      decimals={1}
      fixedDecimals
      disabled={!editing}
      info="rail_condition.glb 끝단 프레임은 그대로 두고, 가운데 롤러 칸을 이어 붙여 0.1 m 단위로 맞춥니다. 롤러를 늘려서 길이를 맞추지 않습니다."
      onCommit={(value) => update(id, value)}
    />
  );
}

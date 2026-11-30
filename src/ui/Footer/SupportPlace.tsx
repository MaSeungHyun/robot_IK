import HintKey from "@/ui/Footer/HintKey";
import { STOP_ROLE_LABEL } from "@/constants/stopPoints";
import { useFloorDrawingStore } from "@/stores/useFloorDrawingStore";
import { EQUIPMENT_NAMES, useSceneStore } from "@/stores/useSceneStore";
import { useShuttleZoneStore } from "@/stores/useShuttleZoneStore";

/** Footer support row while placing equipment, a floor, or a shuttle/stop point. */
export default function SupportPlace() {
  const pending = useSceneStore((state) => state.pending);
  const floorPhase = useFloorDrawingStore((state) => state.drawing?.phase);
  const placingFor = useShuttleZoneStore((state) => state.placingFor);
  const placingRole = useShuttleZoneStore((state) => state.placingRole);

  if (pending === "floor") {
    if (floorPhase === "height") {
      return (
        <>
          <HintKey mouse="left" label="확정" />
          <HintKey shortcut="ESC" label="바닥만 생성" />
        </>
      );
    }
    return (
      <>
        <HintKey mouse="left" label="드래그해서 바닥 생성" />
        <HintKey shortcut="ESC" label="취소" />
      </>
    );
  }

  if (pending) {
    return (
      <>
        <HintKey mouse="left" label={`${EQUIPMENT_NAMES[pending]} 배치`} />
        <HintKey shortcut="ESC" label="취소" />
      </>
    );
  }

  if (placingFor) {
    return (
      <HintKey
        mouse="left"
        label={placingRole ? `${STOP_ROLE_LABEL[placingRole]} 지정` : "셔틀 구역 지정"}
      />
    );
  }

  return null;
}

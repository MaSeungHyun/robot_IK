import { useSceneStore } from "@/stores/useSceneStore";
import type { ConveyorBaseProps } from "@/models/Conveyor/types";

/** Shared shell of every conveyor variant: the belt model, plus its flow arrows in edit mode only. */
export default function ConveyorBase({ model, arrows }: ConveyorBaseProps) {
  const editing = useSceneStore((state) => state.editing);
  return (
    <>
      <primitive object={model} dispose={null} />
      {editing && <primitive object={arrows} dispose={null} />}
    </>
  );
}

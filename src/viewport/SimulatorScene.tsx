import InstancedScene from "@/viewport/instancing/InstancedScene";
import SceneEditor from "@/viewport/editor/SceneEditor";
import FactoryRun from "@/viewport/simulation/FactoryRun";
import { useSceneStore } from "@/stores/useSceneStore";
import type { SimulatorRunProps } from "@/viewport/simulation/types";
import GlbProps from "@/viewport/props/GlbProps";
import ObjectTrackingTarget from "@/viewport/tracking/ObjectTrackingTarget";
import CarDoorDemo, { CAR_DOOR_DEMO } from "@/demo/CarDoorDemo";

type Props = SimulatorRunProps & { simulationRun: number };

export default function SimulatorScene({ simulationRun, ...props }: Props) {
  const editing = useSceneStore((state) => state.editing);
  const demo = useSceneStore((state) => state.demo);

  return (
    <InstancedScene>
      {editing ? <SceneEditor /> : <FactoryRun key={simulationRun} {...props} />}
      {demo === CAR_DOOR_DEMO && <CarDoorDemo />}
      <GlbProps />
      <ObjectTrackingTarget />
    </InstancedScene>
  );
}

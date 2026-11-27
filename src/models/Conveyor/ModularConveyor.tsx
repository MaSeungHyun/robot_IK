import { useMemo } from "react";
import { useGLTF } from "@/lib/three/gltfLoader";
import { conveyorArrows, conveyorTemplate } from "@/models/Conveyor/conveyorTemplate";
import ConveyorBase from "@/models/Conveyor/ConveyorBase";
import { useConveyorRole } from "@/models/Conveyor/useConveyorRole";
import type { ConveyorProps } from "@/models/Conveyor/types";
import { useInstanceModel } from "@/viewport/instancing/useInstanceModel";
import { MODEL } from "@/viewport/models/modelUrls";
import { CONVEYOR_LAYOUT } from "@/constants/conveyorLayoutConfig";

/** Modular rail.glb belt: straight (stretched to conveyorLength) or a curve, per conveyorTurn. Instanced. */
export default function ModularConveyor({ entity }: ConveyorProps) {
  const turn = entity.conveyorTurn;
  const { scene: rail } = useGLTF(MODEL.rail);
  const role = useConveyorRole(entity.id);
  const stretch = (!turn || turn === "straight") && entity.conveyorLength ? entity.conveyorLength / CONVEYOR_LAYOUT.length : 1;
  const model = useMemo(() => { const m = conveyorTemplate(turn, rail, role).clone(true); m.scale.z = stretch; return m; }, [turn, rail, role, stretch]);
  useInstanceModel(model, true);
  // Flow arrows: separate from the instanced belt.
  const arrows = useMemo(() => { const a = conveyorArrows(turn, role).clone(true); a.scale.z = stretch; return a; }, [turn, role, stretch]);
  return <ConveyorBase model={model} arrows={arrows} />;
}

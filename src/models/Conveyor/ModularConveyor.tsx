import { useMemo } from "react";
import { useGLTF } from "@/lib/three/gltfLoader";
import { conveyorArrows, conveyorTemplate } from "@/models/Conveyor/conveyorTemplate";
import ConveyorBase from "@/models/Conveyor/ConveyorBase";
import { useConveyorRole } from "@/models/Conveyor/useConveyorRole";
import type { ConveyorProps } from "@/models/Conveyor/types";
import { useInstanceModel } from "@/viewport/instancing/useInstanceModel";
import { MODEL } from "@/viewport/models/modelUrls";
import { CONVEYOR_LAYOUT } from "@/constants/conveyorLayoutConfig";
import { useConveyorLengthPreview } from "@/stores/conveyorLengthPreview";

/** Modular rail.glb (또는 받은 직선 벨트 GLB): straight 는 conveyorLength 로 Z 스케일, 곡선은 conveyorTurn. Instanced. */
export default function ModularConveyor({ entity, url }: ConveyorProps & { url?: string }) {
  const turn = entity.conveyorTurn;
  const source = url ?? MODEL.rail;
  const { scene: rail } = useGLTF(source);
  const role = useConveyorRole(entity.id);
  const preview = useConveyorLengthPreview(entity.id);
  const length = preview ?? entity.conveyorLength;
  const stretch = (!turn || turn === "straight") && length ? length / CONVEYOR_LAYOUT.length : 1;
  const model = useMemo(() => {
    const m = conveyorTemplate(turn, rail, role, source).clone(true);
    m.scale.z = stretch;
    return m;
  }, [turn, rail, role, source, stretch]);
  useInstanceModel(model, true);
  // Flow arrows: separate from the instanced belt.
  const arrows = useMemo(() => {
    const a = conveyorArrows(turn, role).clone(true);
    a.scale.z = stretch;
    return a;
  }, [turn, role, stretch]);
  return <ConveyorBase model={model} arrows={arrows} />;
}

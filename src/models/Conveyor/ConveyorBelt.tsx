import { RAIL_IN_OUT_CONVEYOR } from "@/constants/railInOutConveyor";
import { useServerAssetModelUrl } from "@/domain/server/serverAssetUrl";
import { isRailInOutRole } from "@/types/layout";
import { railInOutUrl } from "@/models/Conveyor/glbConveyors";
import InOutConveyor from "@/models/Conveyor/InOutConveyor";
import ModularConveyor from "@/models/Conveyor/ModularConveyor";
import PathConveyor from "@/models/Conveyor/PathConveyor";
import type { ConveyorProps } from "@/models/Conveyor/types";
import { useConveyorRole } from "@/models/Conveyor/useConveyorRole";
import { useSceneStore } from "@/stores/useSceneStore";

/** Scene kind "conveyor": spline path → 입하/출고 (받은 GLB 또는 rail_in_out.glb 가변 길이) → modular rail.glb. */
export default function ConveyorBelt({ entity }: ConveyorProps) {
  if (entity.conveyorPath) return <PathConveyor path={entity.conveyorPath} id={entity.id} />;
  return <ConveyorBeltByRole entity={entity} />;
}

function ConveyorBeltByRole({ entity }: ConveyorProps) {
  const role = useConveyorRole(entity.id);
  const serverAsset = useSceneStore((state) => state.settings[entity.id]?.serverAsset);
  const downloaded = useServerAssetModelUrl(serverAsset);
  const straight = (entity.conveyorTurn ?? "straight") === "straight";
  const inOutUrl = downloaded ?? railInOutUrl;
  if (straight && isRailInOutRole(role) && inOutUrl) {
    return <InOutConveyor url={inOutUrl} length={entity.conveyorLength ?? RAIL_IN_OUT_CONVEYOR.defaultLength} id={entity.id} />;
  }
  return <ModularConveyor entity={entity} url={downloaded} />;
}

import { CRANE_CONVEYOR } from "@/constants/craneConveyor";
import { railConditionUrl } from "@/constants/modelAssets";
import { isCranePortRole, isRailInOutRole } from "@/types/layout";
import CraneConveyor from "@/models/Conveyor/CraneConveyor";
import { railInOutUrl } from "@/models/Conveyor/glbConveyors";
import InOutConveyor from "@/models/Conveyor/InOutConveyor";
import ModularConveyor from "@/models/Conveyor/ModularConveyor";
import PathConveyor from "@/models/Conveyor/PathConveyor";
import type { ConveyorProps } from "@/models/Conveyor/types";
import { useConveyorRole } from "@/models/Conveyor/useConveyorRole";

/** Scene kind "conveyor": spline path → 크레인 입출고 (rail_condition 모듈) → 공장 입하/출하 (rail_in_out.glb) → modular rail.glb. */
export default function ConveyorBelt({ entity }: ConveyorProps) {
  if (entity.conveyorPath) return <PathConveyor path={entity.conveyorPath} id={entity.id} />;
  return <ConveyorBeltByRole entity={entity} />;
}

function ConveyorBeltByRole({ entity }: ConveyorProps) {
  const role = useConveyorRole(entity.id);
  const straight = (entity.conveyorTurn ?? "straight") === "straight";
  if (straight && isCranePortRole(role) && railConditionUrl) {
    return <CraneConveyor length={entity.conveyorLength ?? CRANE_CONVEYOR.defaultLength} id={entity.id} />;
  }
  if (straight && isRailInOutRole(role) && entity.conveyorLength && railInOutUrl) {
    return <InOutConveyor url={railInOutUrl} length={entity.conveyorLength} id={entity.id} />;
  }
  return <ModularConveyor entity={entity} />;
}

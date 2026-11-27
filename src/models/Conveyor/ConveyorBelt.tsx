import { railInOutUrl } from "@/models/Conveyor/glbConveyors";
import InOutConveyor from "@/models/Conveyor/InOutConveyor";
import ModularConveyor from "@/models/Conveyor/ModularConveyor";
import PathConveyor from "@/models/Conveyor/PathConveyor";
import type { ConveyorProps } from "@/models/Conveyor/types";

/** Scene kind "conveyor": picks the variant from the entity (spline path → 입하/출하 straight → modular rail.glb). */
export default function ConveyorBelt({ entity }: ConveyorProps) {
  if (entity.conveyorPath) return <PathConveyor path={entity.conveyorPath} id={entity.id} />;
  if (entity.conveyorLength && railInOutUrl && (entity.conveyorTurn ?? "straight") === "straight") return <InOutConveyor url={railInOutUrl} length={entity.conveyorLength} id={entity.id} />;
  return <ModularConveyor entity={entity} />;
}

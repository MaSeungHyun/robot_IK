import { useMemo } from "react";
import { useGLTF } from "@/lib/three/gltfLoader";
import { flowArrows } from "@/models/Conveyor/conveyorTemplate";
import { PATH_SOURCES, pathConveyorModel } from "@/models/Conveyor/glbConveyors";
import ConveyorBase from "@/models/Conveyor/ConveyorBase";
import { beltTop } from "@/models/Conveyor/conveyorGeometry";
import { useConveyorRole } from "@/models/Conveyor/useConveyorRole";
import { pathLength, pathLocalPoint, type ConveyorPathId } from "@/domain/conveyor/conveyorPaths";

/** Spline conveyor: the whole glb rail (never split); boxes follow its extracted centreline. */
export default function PathConveyor({ path, id }: { path: ConveyorPathId; id: string }) {
  const { scene } = useGLTF(PATH_SOURCES[path].url);
  const model = useMemo(() => pathConveyorModel(path, scene), [path, scene]);
  const role = useConveyorRole(id);
  // Flow arrows follow the centreline from its first point to its last (= box flow direction).
  const arrows = useMemo(() => flowArrows(pathLength(path), beltTop(model), role, (s) => pathLocalPoint(path, s)), [path, model, role]);
  return <ConveyorBase model={model} arrows={arrows} />;
}

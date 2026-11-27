import { useEffect, useMemo } from "react";
import { translucentClone } from "@/lib/three/translucentClone";
import { createAgvModel, createRackMobileModel } from "@/lib/three/cycleModels";
import { createPlaceholderAsrsRack, createPlaceholderCrane } from "@/lib/three/craneModels";
import { defaultCraneRig } from "@/domain/crane/craneRig";
import { asrsGridSlots, asrsParams } from "@/domain/rack/asrsLayout";
import { useCycleGlbModels } from "@/viewport/simulation/useCycleGlbModels";

export type ProceduralGhostKind = "agv" | "rack-mobile" | "rack-asrs" | "crane";

/** Translucent placement preview of a procedural pallet-cycle model (AGV, Rack_m). */
export default function ProceduralGhost({ kind }: { kind: ProceduralGhostKind }) {
  useCycleGlbModels();
  const ghost = useMemo(() => translucentClone(
    kind === "agv" ? createAgvModel().root
      : kind === "crane" ? createPlaceholderCrane(defaultCraneRig(undefined))
        : kind === "rack-asrs" ? createPlaceholderAsrsRack(asrsGridSlots(asrsParams(undefined)))
          : createRackMobileModel()), [kind]);
  useEffect(() => ghost.dispose, [ghost]);
  return <primitive object={ghost.model} dispose={null} />;
}

import { useMemo } from "react";
import { createAgvModel } from "@/lib/three/cycleModels";
import { useCycleGlbModels } from "@/viewport/simulation/useCycleGlbModels";

/** Lifting AGV body (AGV.glb, same model as the simulation). */
export default function AgvBody() {
  useCycleGlbModels();
  const model = useMemo(() => createAgvModel().root, []);
  return <primitive object={model} />;
}

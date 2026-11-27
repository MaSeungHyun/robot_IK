import { useMemo } from "react";
import { createRackMobileModel } from "@/lib/three/cycleModels";
import { useCycleGlbModels } from "@/viewport/simulation/useCycleGlbModels";

/** Rack_m (mobile rack) model: a separate object from Rack.glb, never instanced together with it. */
export default function RackMobile() {
  useCycleGlbModels();
  const model = useMemo(() => createRackMobileModel(), []);
  return <primitive object={model} userData={{ excludeFromInstancing: true }} />;
}

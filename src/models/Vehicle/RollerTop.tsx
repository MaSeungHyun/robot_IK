import { useMemo } from "react";
import { createRollerTopModel } from "@/lib/three/cycleModels";

/** Roller top mounted on a shipping ("ship" role) AMR. */
export default function RollerTop() {
  const model = useMemo(() => createRollerTopModel(), []);
  return <primitive object={model} />;
}

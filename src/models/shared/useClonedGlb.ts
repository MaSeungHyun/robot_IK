import { useMemo } from "react";
import { useGLTF } from "@/lib/three/gltfLoader";

/** GLB as authored (no scaling): one deep clone per mounted instance, so each instance can move its own nodes. */
export function useClonedGlb(url: string) {
  const { scene } = useGLTF(url);
  return useMemo(() => scene.clone(true), [scene]);
}

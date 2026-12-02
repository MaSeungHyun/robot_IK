import { useGLTF } from "@/lib/three/gltfLoader";
import { useEffect, useMemo } from "react";
import { buildModelGhost, type GhostModelKind } from "@/viewport/editor/ghostModels";

/** Translucent placement preview of a GLB. `url` is the cache key (useGLTF + useMemo). */
export default function ModelGhost({ kind, url }: { kind: GhostModelKind; url: string }) {
  const { scene } = useGLTF(url);
  const ghost = useMemo(() => buildModelGhost(kind, scene), [scene, kind]);

  useEffect(() => ghost.dispose, [ghost]);

  return <primitive object={ghost.model} dispose={null} />;
}
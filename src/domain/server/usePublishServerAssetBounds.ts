import { useLayoutEffect } from "react";
import type { Object3D } from "three";
import {
  measureLocalXz,
  serverAssetBoundsKey,
  setServerAssetBounds,
} from "@/domain/server/serverAssetBounds";

/** When a downloaded GLB mounts, cache its local XZ size for minimap / nav footprints. */
export function usePublishServerAssetBounds(
  ref: { id: string; version: string } | null | undefined,
  root: Object3D | null | undefined,
) {
  const key = serverAssetBoundsKey(ref);
  useLayoutEffect(() => {
    if (!key || !root) return;
    const size = measureLocalXz(root);
    if (size[0] > 0.05 && size[1] > 0.05) setServerAssetBounds(key, size);
  }, [key, root]);
}

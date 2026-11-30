import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Vector3, type ShaderMaterial } from "three";
import { createLinkFlowMaterial, createRibbon, setLinkFlowColor, setLinkFlowState } from "@/viewport/editor/links/linkFlow";
import { LINK_COLOR } from "@/viewport/editor/links/linkPoints";

/**
 * Link-path ShaderMaterial + ribbon geometry that stays valid under React Strict Mode.
 *
 * LinkPath used to dispose both in useEffect cleanups. Strict Mode (main.tsx) runs those cleanups
 * right after the first mount, while the mesh is still using the same memoized resources. The
 * ribbons can keep drawing until the next update (picking a link-mode source changes width/color/
 * opacity) and then vanish. This hook defers unmount dispose to a microtask and cancels it if the
 * same instance is set up again; replaced ribbons are disposed immediately.
 */
export function useLinkFlowRibbon(
  points: Vector3[],
  width: number,
  color: string,
  opacity: number,
  selected: boolean,
) {
  const materialRef = useRef<ShaderMaterial | null>(null);
  const ribbonRef = useRef<ReturnType<typeof createRibbon> | null>(null);
  const skipDispose = useRef(false);
  const built = useRef({ points, width });
  const argsRef = useRef({ points, width });
  argsRef.current = { points, width };
  const [, bump] = useState(0);

  if (!materialRef.current) materialRef.current = createLinkFlowMaterial(LINK_COLOR);
  if (!ribbonRef.current) ribbonRef.current = createRibbon(points, width);

  useLayoutEffect(() => {
    const material = materialRef.current;
    let ribbon = ribbonRef.current;
    if (!material || !ribbon) return;
    if (built.current.points !== points || built.current.width !== width) {
      const prev = ribbon;
      ribbon = ribbonRef.current = createRibbon(points, width);
      prev.geometry.dispose();
      built.current = { points, width };
      bump((n) => n + 1);
    }
    setLinkFlowColor(material, color);
    setLinkFlowState(material, opacity, ribbon.length, selected);
  }, [points, width, color, opacity, selected]);

  useEffect(() => {
    skipDispose.current = true;
    if (!materialRef.current) {
      const { points: nextPoints, width: nextWidth } = argsRef.current;
      materialRef.current = createLinkFlowMaterial(LINK_COLOR);
      ribbonRef.current = createRibbon(nextPoints, nextWidth);
      built.current = { points: nextPoints, width: nextWidth };
      bump((n) => n + 1);
    }
    return () => {
      const material = materialRef.current;
      const ribbon = ribbonRef.current;
      materialRef.current = null;
      ribbonRef.current = null;
      skipDispose.current = false;
      queueMicrotask(() => {
        if (skipDispose.current) return;
        material?.dispose();
        ribbon?.geometry.dispose();
      });
    };
  }, []);

  return {
    material: materialRef.current,
    geometry: ribbonRef.current.geometry,
    length: ribbonRef.current.length,
  };
}

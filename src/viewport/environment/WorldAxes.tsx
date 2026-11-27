import { useEffect, useMemo } from "react";
import {
  BufferGeometry,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineSegments,
} from "three";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { GRID_SIZE, INFINITE_GRID_SIZE } from "./SceneGrid";
import { UNDERLAY_AXES_RENDER_ORDER, applyGridUnderlay } from "./gridUnderlay";

/** 축 선의 반 길이. WebGL은 격자(GRID_SIZE)와 같은 범위에서 끝나고, WebGPU는 무한 격자 평면(INFINITE_GRID_SIZE)과 같이 사실상 끝없이 이어진다. */
const EXTENT = GRID_SIZE / 2;
const EXTENT_WEBGPU = INFINITE_GRID_SIZE / 2;
/** Just above the grid (at -0.01) to avoid z-fighting, still below the floor plane. */
const Y = -0.005;
/** Same hues as the view gizmo (AxisGizmo). */
const X_COLOR = "#ff2060";
const Z_COLOR = "#2080ff";

function axisLine(color: string, x: number, z: number) {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute([-x, Y, -z, x, Y, z], 3),
  );
  const line = new LineSegments(
    geometry,
    new LineBasicMaterial({
      color,
      toneMapped: false,
      transparent: true,
      opacity: 0.85,
    }),
  );
  line.raycast = () => {};
  line.castShadow = line.receiveShadow = false;
  line.frustumCulled = false;
  // 격자와 같은 이유로 깊이 검사 없이 먼저 그린다: 긴 선의 깊이 오차로 바닥 위에 점선처럼 비치지 않게.
  applyGridUnderlay(line.material);
  line.renderOrder = UNDERLAY_AXES_RENDER_ORDER;
  return line;
}

/** Blender-style world X (red) and Z (blue) axis lines through the origin, drawn with the grid. */
export default function WorldAxes() {
  const webgpu = useViewportSettingsStore((state) => state.activeRenderer === "webgpu");
  const extent = webgpu ? EXTENT_WEBGPU : EXTENT;
  const lines = useMemo(
    () => [axisLine(X_COLOR, extent, 0), axisLine(Z_COLOR, 0, extent)],
    [extent],
  );
  useEffect(
    () => () =>
      lines.forEach((line) => {
        line.geometry.dispose();
        (line.material as LineBasicMaterial).dispose();
      }),
    [lines],
  );
  return (
    <>
      {lines.map((line) => (
        <primitive key={line.uuid} object={line} renderOrder={UNDERLAY_AXES_RENDER_ORDER} />
      ))}
    </>
  );
}

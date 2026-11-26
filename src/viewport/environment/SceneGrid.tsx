import { Grid } from "@react-three/drei";
import type { Material, Object3D } from "three";
import { useSceneStore } from "@/stores/useSceneStore";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";

/** 편집 격자 크기·색. WebGPU는 drei Grid(GLSL) 대신 gridHelper를 쓴다. */
const GRID_SIZE = 10000;
const GRID_DIVISIONS = 10000;
const GRID_CELL_COLOR = "#666666";
const GRID_SECTION_COLOR = "#555555";
const GRID_CELL_SIZE = 0.25;
const GRID_SECTION_SIZE = 1;
const GRID_FADE_DISTANCE = 100000;
const GRID_Y = -0.01;

/**
 * The grid must not write depth: the world axis lines sit only 5 mm above it, which a 24-bit depth
 * buffer cannot separate at distance (z-fighting / flicker). Axes draw after the grid (renderOrder),
 * so without grid depth they always win, while floors and equipment still occlude both.
 */
const skipDepthWrite = (object: Object3D | null) => {
  const material = (object as { material?: Material | Material[] } | null)?.material;
  for (const item of Array.isArray(material) ? material : material ? [material] : []) item.depthWrite = false;
};

/** 편집 모드에서만 보이는 바닥 격자. 시뮬레이션 재생 중에는 숨긴다. */
export function SceneGrid() {
  const showGrid = useSceneStore((state) => state.editing);
  const webgpu = useViewportSettingsStore((state) => state.activeRenderer === "webgpu");
  if (!showGrid) return null;

  if (webgpu) {
    // drei Grid is a GLSL ShaderMaterial (WebGL only): a finite line grid, same cell/section colours.
    return <gridHelper ref={skipDepthWrite} args={[GRID_SIZE, GRID_DIVISIONS, GRID_SECTION_COLOR, GRID_CELL_COLOR]} position={[0, GRID_Y, 0]} />;
  }

  return (
    <Grid
      ref={skipDepthWrite}
      infiniteGrid
      followCamera
      cellSize={GRID_CELL_SIZE}
      sectionSize={GRID_SECTION_SIZE}
      // cellColor="#23313e"
      // sectionColor="#344656"
      cellColor={GRID_CELL_COLOR}
      sectionColor={GRID_SECTION_COLOR}
      fadeDistance={GRID_FADE_DISTANCE}
      position={[0, GRID_Y, 0]}
    />
  );
}

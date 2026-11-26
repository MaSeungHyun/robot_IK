import { Grid } from "@react-three/drei";
import { Suspense, lazy } from "react";
import type { Material, Object3D } from "three";
import { useSceneStore } from "@/stores/useSceneStore";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";

/** 편집 격자·월드 X/Z 축의 한 변 길이 (월드 단위). 격자와 축이 같은 범위에서 끝난다. */
export const GRID_SIZE = 5000;
/** WebGPU 무한 격자 평면의 한 변 길이. 카메라를 따라다니므로 카메라 far보다 충분히 크게 잡는다. WorldAxes의 WebGPU 축 길이도 이 값을 쓴다. */
export const INFINITE_GRID_SIZE = 20000;
/** 지연 로드: three/webgpu를 쓰는 WebGPU 전용 모듈이라 WebGL 번들에는 넣지 않는다. */
const InfiniteGridWebGPU = lazy(() => import("./InfiniteGridWebGPU"));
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
    // drei Grid is a GLSL ShaderMaterial (WebGL only): the TSL port draws the same infinite grid.
    return (
      <Suspense fallback={null}>
        <InfiniteGridWebGPU
          cellSize={GRID_CELL_SIZE}
          sectionSize={GRID_SECTION_SIZE}
          cellColor={GRID_CELL_COLOR}
          sectionColor={GRID_SECTION_COLOR}
          fadeDistance={GRID_FADE_DISTANCE}
          size={INFINITE_GRID_SIZE}
          y={GRID_Y}
        />
      </Suspense>
    );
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

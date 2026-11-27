import { Grid } from "@react-three/drei";
import { Suspense, lazy } from "react";
import type { Material, Object3D } from "three";
import { useSceneStore } from "@/stores/useSceneStore";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { UNDERLAY_GRID_RENDER_ORDER, applyGridUnderlay } from "@/viewport/environment/gridUnderlay";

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
 * WebGL drei Grid 설정: 불투명 큐 맨 앞에서 깊이 검사 없이 그린다 (gridUnderlay.ts).
 * 큰 무한 격자 평면의 깊이 오차로 바닥 위에 비치지 않게 하고, 바닥·설비가 그 위를 덮는다.
 */
const setupGrid = (object: Object3D | null) => {
  if (!object) return;
  object.renderOrder = UNDERLAY_GRID_RENDER_ORDER;
  object.traverse((child) => {
    child.renderOrder = UNDERLAY_GRID_RENDER_ORDER;
  });
  // 깊이 검사 없이 불투명 큐 맨 앞에서 그린다: 큰 평면의 깊이 오차로 바닥 위에 비치지 않게 (gridUnderlay.ts).
  applyGridUnderlay((object as { material?: Material | Material[] }).material);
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
      ref={setupGrid}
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

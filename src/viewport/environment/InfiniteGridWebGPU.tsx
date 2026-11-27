import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, DoubleSide, PlaneGeometry, Vector2, Vector3, type Mesh } from "three";
import { abs, float, fract, fwidth, length, min, mix, pow, positionLocal, uniform, vec4 } from "three/tsl";
import { NodeMaterial } from "three/webgpu";
import { useDeferredDispose } from "@/lib/three/useDeferredDispose";
import { UNDERLAY_GRID_RENDER_ORDER, applyGridUnderlay } from "@/viewport/environment/gridUnderlay";

/** 선 두께 (drei Grid 기본값과 같다). 칸 선은 가늘게, 구역 선은 한 픽셀 두께. */
const CELL_THICKNESS = 0.5;
const SECTION_THICKNESS = 1;
/** 거리 페이드 곡선 지수 (drei Grid fadeStrength 기본값). */
const FADE_STRENGTH = 1;
/** 구역 선이 아닌 칸 선의 투명도 비율 (drei Grid 셰이더와 같다). */
const CELL_ALPHA_SCALE = 0.75;

const noRaycast = () => {};
/** 선택 아웃라인·피킹에서 제외하는 표시. */
const NO_OUTLINE = { noOutline: true };

type Props = {
  /** 칸 / 구역 크기 (월드 단위). 구역 크기는 칸 크기의 배수여야 한다. */
  cellSize: number;
  sectionSize: number;
  cellColor: string;
  sectionColor: string;
  /** 카메라에서 이 거리(월드 단위)에 이르면 선이 완전히 사라진다. */
  fadeDistance: number;
  /** 평면 한 변 길이. 카메라 far보다 충분히 커야 끝이 보이지 않는다. */
  size: number;
  y: number;
};

/**
 * WebGPU infinite grid: drei's GLSL infiniteGrid port in TSL. One large plane follows the camera in XZ
 * (snapped to the section size so the local pattern equals the world pattern: no swimming); anti-aliased
 * lines come from fwidth on the plane-local coordinates, faded by distance from the camera.
 */
export default function InfiniteGridWebGPU({ cellSize, sectionSize, cellColor, sectionColor, fadeDistance, size, y }: Props) {
  const mesh = useRef<Mesh>(null);
  const geometry = useMemo(() => new PlaneGeometry(size, size).rotateX(-Math.PI / 2), [size]);
  const { material, cameraOffset } = useMemo(() => {
    const cameraOffset = uniform(new Vector2());
    const cell = uniform(new Vector3(...new Color(cellColor).toArray()));
    const section = uniform(new Vector3(...new Color(sectionColor).toArray()));

    const lines = (gridSize: number, thickness: number) => {
      const r = positionLocal.xz.div(gridSize);
      const grid = abs(fract(r.sub(0.5)).sub(0.5)).div(fwidth(r));
      return float(1).sub(min(min(grid.x, grid.y).add(1).sub(thickness), 1));
    };
    const g1 = lines(cellSize, CELL_THICKNESS);
    const g2 = lines(sectionSize, SECTION_THICKNESS);
    const fade = float(1).sub(min(length(positionLocal.xz.sub(cameraOffset)).div(fadeDistance), 1));
    const alpha = g1.add(g2).mul(pow(fade, FADE_STRENGTH));

    const material = new NodeMaterial();
    material.name = "SceneGrid.infinite";
    material.fragmentNode = vec4(mix(cell, section, min(float(1), g2.mul(SECTION_THICKNESS))), mix(alpha.mul(CELL_ALPHA_SCALE), alpha, g2));
    material.side = DoubleSide;
    material.fog = false;
    // 깊이 검사 없이 불투명 큐 맨 앞에서 그린다 (gridUnderlay.ts).
    applyGridUnderlay(material);
    return { material, cameraOffset };
  }, [cellSize, sectionSize, cellColor, sectionColor, fadeDistance]);
  useDeferredDispose(geometry);
  useDeferredDispose(material);
  useEffect(() => {
    const object = mesh.current;
    if (!object) return;
    object.renderOrder = UNDERLAY_GRID_RENDER_ORDER;
    object.castShadow = object.receiveShadow = false;
  }, []);

  useFrame(({ camera }) => {
    const object = mesh.current;
    if (!object) return;
    const x = Math.round(camera.position.x / sectionSize) * sectionSize;
    const z = Math.round(camera.position.z / sectionSize) * sectionSize;
    object.position.set(x, y, z);
    cameraOffset.value.set(camera.position.x - x, camera.position.z - z);
  });

  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} raycast={noRaycast} userData={NO_OUTLINE} />;
}

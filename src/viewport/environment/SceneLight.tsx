import { useLayoutEffect, type Ref } from "react";
import { useThree } from "@react-three/fiber";
import type { AmbientLight } from "three";
import { useSceneStore } from "@/stores/useSceneStore";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import {
  DEFAULT_AMBIENT_INTENSITY,
  SCENE_LIGHT_GROUND_COLOR,
  SCENE_LIGHT_HEMI_INTENSITY,
  SCENE_LIGHT_SKY_COLOR,
} from "@/viewport/environment/sceneLightConfig";

/**
 * Blender의 Scene Light처럼 씬 전체를 균일하고 분명하게 밝힌다.
 * 앰비언트와 반구광은 항상 마운트해 두고, 꺼져 있을 때는 강도만 0으로 둔다.
 * 슬라이더 값은 다음 프레임을 기다리지 않고 바로 적용한다.
 */
export function SceneLight({ lightRef }: { lightRef: Ref<AmbientLight> }) {
  const lighting = useSceneStore((state) => state.lighting);
  const sceneLight = useViewportSettingsStore((state) => state.sceneLight);
  const invalidate = useThree((state) => state.invalidate);
  const ambient = sceneLight > 0 ? sceneLight : lighting ? 0 : DEFAULT_AMBIENT_INTENSITY;
  const hemi = sceneLight > 0 ? SCENE_LIGHT_HEMI_INTENSITY : 0;

  useLayoutEffect(() => {
    invalidate();
  }, [ambient, hemi, invalidate]);

  return (
    <>
      <ambientLight ref={lightRef} intensity={ambient} visible />
      <hemisphereLight
        color={SCENE_LIGHT_SKY_COLOR}
        groundColor={SCENE_LIGHT_GROUND_COLOR}
        intensity={hemi}
        visible
      />
    </>
  );
}

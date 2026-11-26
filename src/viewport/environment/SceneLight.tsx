import type { Ref } from "react";
import type { AmbientLight } from "three";
import { useSceneStore } from "@/stores/useSceneStore";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";

/**
 * 장면 조명(Scene Light) 앰비언트 강도.
 * Linear sRGB 출력과 AgX 톤매핑에서도 블렌더 Scene Light처럼 분명히 밝아 보이게 둔다. (이전 2)
 */
const SCENE_LIGHT_INTENSITY = 8;

/**
 * 장면 조명 반구광 강도.
 * 위에서 부드럽게 채워 앰비언트와 함께 균일한 스튜디오 조명처럼 보이게 한다.
 */
const SCENE_LIGHT_HEMI_INTENSITY = 1;

/** 반구광 하늘 색. 살짝 차가운 흰색. */
const SCENE_LIGHT_SKY_COLOR = "#e8f0ff";

/** 반구광 지면 색. 하늘보다 어둡고 낮은 채도의 따뜻한 회색. */
const SCENE_LIGHT_GROUND_COLOR = "#3d3328";

/** 템플릿 조명이 없고 장면 조명도 꺼져 있을 때 쓰는 기본 앰비언트 강도. 블룸 라이트 목록에도 연결된다. */
const DEFAULT_AMBIENT_INTENSITY = 2;

/**
 * Blender의 Scene Light처럼 씬 전체를 균일하고 분명하게 밝힌다.
 * 켜져 있으면 강한 앰비언트와 부드러운 반구광을 쓰고, 꺼져 있으면 템플릿 조명이 없을 때만 기본 앰비언트를 켠다.
 */
export function SceneLight({ lightRef }: { lightRef: Ref<AmbientLight> }) {
  const lighting = useSceneStore((state) => state.lighting);
  const enabled = useViewportSettingsStore((state) => state.sceneLight);
  const visible = enabled || !lighting;
  const intensity = enabled ? SCENE_LIGHT_INTENSITY : DEFAULT_AMBIENT_INTENSITY;

  return (
    <>
      <ambientLight ref={lightRef} intensity={intensity} visible={visible} />
      {enabled && (
        <hemisphereLight
          color={SCENE_LIGHT_SKY_COLOR}
          groundColor={SCENE_LIGHT_GROUND_COLOR}
          intensity={SCENE_LIGHT_HEMI_INTENSITY}
        />
      )}
    </>
  );
}

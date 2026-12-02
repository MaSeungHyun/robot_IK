import { useEffect, useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, MathUtils, type Scene, type Texture } from "three";
import {
  applyEnvironmentIntensity,
  applyRendererEnvironment,
} from "@/viewport/environment/applySceneEnvironment";
import { loadEnvironment, loadEnvironmentFromFile } from "@/viewport/environment/sceneEnvironmentConfig";
import { loadCustomHdr } from "@/lib/storage/hdrFileStore";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";

/** Blender World 처럼 배경 표시·흐림·밝기와 HDR 회전을 씬에 적용한다. base 는 프리셋이 정한 배경이다. */
function applyWorld(scene: Scene, base: Scene["background"], colorBackground: Color) {
  const settings = useViewportSettingsStore.getState();
  const rotation = MathUtils.degToRad(settings.hdrRotation);
  scene.environmentRotation.set(0, rotation, 0);
  scene.backgroundRotation.set(0, rotation, 0);
  scene.backgroundBlurriness = settings.backgroundBlur;
  scene.backgroundIntensity = settings.backgroundIntensity;
  let wanted: Scene["background"] = base;
  if (settings.backgroundMode === "color") {
    colorBackground.set(settings.backgroundColor);
    wanted = colorBackground;
  } else if (settings.backgroundMode === "hdr" && scene.environment) {
    wanted = scene.environment;
  }
  if (scene.background !== wanted) scene.background = wanted;
}

/** Applies SCENE_ENVIRONMENT (see sceneEnvironmentConfig.ts) to the renderer and scene for the active lighting preset. */
export default function SceneEnvironment({ preset }: { preset: "factory" | "default" }) {
  const get = useThree((state) => state.get);
  const invalidate = useThree((state) => state.invalidate);
  const hdrSource = useViewportSettingsStore((state) => state.hdrSource);
  const hdrCustomRevision = useViewportSettingsStore((state) => state.hdrCustomRevision);
  const hdrIntensity = useViewportSettingsStore((state) => state.hdrIntensity);
  const exposure = useViewportSettingsStore((state) => state.exposure);
  const backgroundMode = useViewportSettingsStore((state) => state.backgroundMode);
  const backgroundColor = useViewportSettingsStore((state) => state.backgroundColor);
  const backgroundIntensity = useViewportSettingsStore((state) => state.backgroundIntensity);
  const backgroundBlur = useViewportSettingsStore((state) => state.backgroundBlur);
  const hdrRotation = useViewportSettingsStore((state) => state.hdrRotation);
  // 프리셋이 정한 배경 (공장은 검정, 기본은 원래 값). 배경 표시가 default 이면 이 값으로 되돌린다.
  const baseBackground = useRef<Scene["background"]>(null);
  const colorBackground = useRef(new Color());

  // 슬라이더 값은 다음 프레임을 기다리지 않고 바로 그린다.
  useEffect(() => {
    invalidate();
  }, [hdrIntensity, exposure, backgroundMode, backgroundColor, backgroundIntensity, backgroundBlur, hdrRotation, invalidate]);

  // 매 프레임 적용: 설정 파일 HMR과 다른 코드의 덮어쓰기도 바로 반영된다.
  useFrame(() => {
    const { gl, scene } = get();
    applyRendererEnvironment(gl);
    applyEnvironmentIntensity(scene, preset);
    applyWorld(scene, baseBackground.current, colorBackground.current);
  }, 0);

  useLayoutEffect(() => {
    const { gl } = get();
    applyRendererEnvironment(gl);
  }, [get]);

  useLayoutEffect(() => {
    const { scene } = get();
    let disposed = false;
    let environment: Texture | null = null;
    const background = scene.background;
    if (preset === "factory") scene.background = new Color(0x000000);
    baseBackground.current = scene.background;
    applyEnvironmentIntensity(scene, preset);
    const source = async () => {
      if (hdrSource === "custom") {
        const stored = await loadCustomHdr().catch(() => null);
        // 저장된 파일이 없거나 읽을 수 없으면 내장 공장 HDR 로 대신한다.
        // 프로젝트가 기억한 파일 이름과 다른 파일이면(다른 PC 등) 대신 쓰지 않고 공장 HDR 로 둔다.
        const expected = useViewportSettingsStore.getState().hdrCustomName;
        if (stored && (!expected || stored.name === expected)) return loadEnvironmentFromFile(stored.blob, stored.name).catch(() => loadEnvironment());
      }
      return loadEnvironment();
    };
    if (hdrSource === "none") scene.environment = null;
    else {
      void source().then((texture) => {
        if (disposed) {
          texture.dispose();
          return;
        }
        environment = texture;
        scene.environment = texture;
        applyEnvironmentIntensity(scene, preset);
        invalidate();
      }).catch((error: unknown) => console.warn("[SceneEnvironment] HDR load failed", error));
    }
    return () => {
      disposed = true;
      scene.background = background;
      if (environment) {
        if (scene.environment === environment) scene.environment = null;
        environment.dispose();
      }
    };
  }, [get, invalidate, preset, hdrSource, hdrCustomRevision]);

  return null;
}

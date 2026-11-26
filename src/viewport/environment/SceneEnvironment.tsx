import { useLayoutEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, type Texture } from "three";
import {
  applyEnvironmentIntensity,
  applyRendererEnvironment,
} from "@/viewport/environment/applySceneEnvironment";
import { loadEnvironment } from "@/viewport/environment/sceneEnvironmentConfig";

/** Applies SCENE_ENVIRONMENT (see sceneEnvironmentConfig.ts) to the renderer and scene for the active lighting preset. */
export default function SceneEnvironment({ preset }: { preset: "factory" | "default" }) {
  const get = useThree((state) => state.get);

  // 매 프레임 적용: 설정 파일 HMR과 다른 코드의 덮어쓰기도 바로 반영된다.
  useFrame(() => {
    const { gl, scene } = get();
    applyRendererEnvironment(gl);
    applyEnvironmentIntensity(scene, preset);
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
    applyEnvironmentIntensity(scene, preset);
    void loadEnvironment().then((texture) => {
      if (disposed) {
        texture.dispose();
        return;
      }
      environment = texture;
      scene.environment = texture;
      applyEnvironmentIntensity(scene, preset);
    }).catch((error: unknown) => console.warn("[SceneEnvironment] HDR load failed", error));
    return () => {
      disposed = true;
      scene.background = background;
      if (environment) {
        if (scene.environment === environment) scene.environment = null;
        environment.dispose();
      }
    };
  }, [get, preset]);

  return null;
}

import type { Ref } from "react";
import type { AmbientLight } from "three";
import { useSceneStore } from "@/stores/useSceneStore";
import FactoryLighting from "./FactoryLighting";
import { SceneGrid } from "./SceneGrid";
import { SceneLight } from "./SceneLight";
import SceneEnvironment from "./SceneEnvironment";
import ShadowLight from "./ShadowLight";
import WorldAxes from "./WorldAxes";

/** 조명·격자·그림자·배경 등 기존 장면 환경을 한곳에서 조립한다. 새로운 효과는 추가하지 않는다. */
export function Environment({ ambientRef }: { ambientRef: Ref<AmbientLight> }) {
  const lighting = useSceneStore((state) => state.lighting);
  const showGrid = useSceneStore((state) => state.editing);

  return (
    <>
      <SceneGrid />
      {showGrid && <WorldAxes />}
      {/* <color attach="background" args={["#101820"]} /> */}
      <SceneLight lightRef={ambientRef} />
      <SceneEnvironment preset={lighting === "factory" ? "factory" : "default"} />
      {lighting === "factory" ? <FactoryLighting /> : <ShadowLight />}
    </>
  );
}

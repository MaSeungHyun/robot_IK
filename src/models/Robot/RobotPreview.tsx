import { useGLTF } from "@/lib/three/gltfLoader";
import { useMemo } from "react";
import { robotArmUrl as robotUrl } from "@/constants/modelAssets";
import { useInstanceModel } from "@/viewport/instancing/useInstanceModel";
import { poseRobotHome } from "@/domain/robot/ik/joints";

/** 에디터용 로봇 미리보기. `modelUrl` 생략 = 기본 RobotArm.glb. */
export default function RobotPreview({ modelUrl }: { modelUrl?: string }) {
  const { scene } = useGLTF(modelUrl ?? robotUrl);
  const model = useMemo(() => poseRobotHome(scene.clone(true)), [scene]);
  useInstanceModel(model);
  return <primitive object={model} />;
}

import CameraRig from "@/viewport/camera/CameraRig";
import CameraTracker from "@/viewport/camera/CameraTracker";
import WalkControls from "@/viewport/walk/WalkControls";

/** 카메라 리그·추적·워크 모드 조작을 한 그룹으로 모은다. */
export default function ViewportCamera() {
  return (
    <>
      <CameraRig />
      <CameraTracker />
      <WalkControls />
    </>
  );
}

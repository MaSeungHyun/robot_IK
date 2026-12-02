import { Vector3, type Camera, type OrthographicCamera, type PerspectiveCamera } from "three";
import { TRANSFORM_CONTROLS_SIZE } from "@/constants/viewport";

/** Local radius of the X/Y/Z rotate rings in TransformControls (CircleGeometry / TorusGeometry). */
const RING_LOCAL_RADIUS = 1;

/**
 * World-space scale of a TransformControls handle, matching three-stdlib
 * TransformControlsGizmo (the implementation @react-three/drei uses):
 * factor * size / 7. three/examples uses / 4; do not copy that or the wedge
 * will overshoot the ring.
 */
export function transformControlsHandleScale(
  camera: Camera,
  worldPosition: Vector3,
  size = TRANSFORM_CONTROLS_SIZE,
) {
  let factor: number;
  if ((camera as OrthographicCamera).isOrthographicCamera) {
    const ortho = camera as OrthographicCamera;
    factor = (ortho.top - ortho.bottom) / ortho.zoom;
  } else {
    const persp = camera as PerspectiveCamera;
    factor =
      camera.position.distanceTo(worldPosition) *
      Math.min((1.9 * Math.tan((Math.PI * persp.fov) / 360)) / persp.zoom, 7);
  }
  return (factor * size) / 7;
}

/** World-space radius of the X/Y/Z rotation rings. */
export function transformControlsRotateRingRadius(
  camera: Camera,
  worldPosition: Vector3,
  size = TRANSFORM_CONTROLS_SIZE,
) {
  return transformControlsHandleScale(camera, worldPosition, size) * RING_LOCAL_RADIUS;
}

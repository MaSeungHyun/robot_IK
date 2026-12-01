import { Box3, Vector3, type Object3D } from "three";

/** 흐름 화살표를 벨트 윗면보다 띄우는 높이 (m). 너무 낮으면 먼 카메라·얕은 각도에서 벨트와 깊이 충돌한다. */
const BELT_ARROW_LIFT = 0.02;

const _box = new Box3();
const _corner = new Vector3();

/**
 * Arrow height on a glb belt, in the model's local frame (not the world AABB).
 * `Box3.setFromObject` is world-space, so a posed parent would otherwise give the wrong Y.
 */
export const beltTop = (model: Object3D) => {
  model.updateWorldMatrix(true, true);
  _box.setFromObject(model);
  let maxY = -Infinity;
  for (let i = 0; i < 8; i++) {
    _corner.set(
      i & 1 ? _box.max.x : _box.min.x,
      i & 2 ? _box.max.y : _box.min.y,
      i & 4 ? _box.max.z : _box.min.z,
    );
    model.worldToLocal(_corner);
    if (_corner.y > maxY) maxY = _corner.y;
  }
  return (Number.isFinite(maxY) ? maxY : 0) + BELT_ARROW_LIFT;
};

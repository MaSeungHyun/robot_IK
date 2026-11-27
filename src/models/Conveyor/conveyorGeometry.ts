import { Box3, type Object3D } from "three";

/** 흐름 화살표를 벨트 윗면보다 띄우는 높이 (m) */
const BELT_ARROW_LIFT = 0.008;

/** Arrow height on a glb belt: just above the model's top (local frame of the entity). */
export const beltTop = (model: Object3D) => new Box3().setFromObject(model).max.y + BELT_ARROW_LIFT;

import type { Object3D } from "three";
import type { SceneEquipment } from "@/types/layout";

/** Every conveyor variant draws a belt model plus its edit-mode flow arrows through ConveyorBase. */
export type ConveyorBaseProps = {
  /** Belt model (local frame of the entity). */
  model: Object3D;
  /** Flow arrows, shown in edit mode only (hidden while Play runs). */
  arrows: Object3D;
};

/** Props of the kind-level conveyor component; ConveyorBelt picks the variant from the entity. */
export type ConveyorProps = { entity: SceneEquipment };

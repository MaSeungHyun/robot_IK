import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import { MODEL_FOOTPRINT } from "@/constants/footprints";

/** Shared dock pad geometry and tints (one material per grade, so the instanced scene batches them). */
export const dockGeometry = new PlaneGeometry(MODEL_FOOTPRINT.dock[0], MODEL_FOOTPRINT.dock[1]);
/** 일반 도크 바닥 패드 색 (1.3 m 정사각) */
export const dockMaterial = new MeshBasicMaterial({
  color: "#075985",
  transparent: true,
  opacity: 0.75,
});
/** 불량 팔레트 전용 도크 색 (--color-fault) */
export const defectDockMaterial = new MeshBasicMaterial({
  color: "#f94258",
  transparent: true,
  opacity: 0.75,
});

/** Dock tint meshes (both grades) for the startup shader warm-up. */
export const dockWarmupModel = () => {
  const group = new Group();
  for (const material of [dockMaterial, defectDockMaterial]) group.add(new Mesh(dockGeometry, material));
  return group;
};

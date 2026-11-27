import { useMemo } from "react";
import { Group, Mesh } from "three";
import { useInstanceModel } from "@/viewport/instancing/useInstanceModel";
import { useSceneStore } from "@/stores/useSceneStore";
import { defectDockMaterial, dockGeometry, dockMaterial } from "@/models/Dock/dockMaterials";

export default function Dock({ id }: { id?: string }) {
  const defect = useSceneStore(
    (state) => id !== undefined && state.settings[id]?.acceptGrade === "defect",
  );
  // A new model per grade re-registers with the instanced scene, which batches by material.
  const model = useMemo(() => {
    const group = new Group(),
      mesh = new Mesh(dockGeometry, defect ? defectDockMaterial : dockMaterial);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.004;

    group.add(mesh);
    return group;
  }, [defect]);
  useInstanceModel(model, true);
  return <primitive object={model} dispose={null} />;
}

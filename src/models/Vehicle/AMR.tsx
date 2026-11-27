import { useGLTF } from "@/lib/three/gltfLoader";
import { useContext, useEffect, useMemo } from "react";
import {
  Box3,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { amrUrl } from "@/constants/modelAssets";
import { useInstanceModel } from "@/viewport/instancing/useInstanceModel";
import { selectionContext } from "@react-three/postprocessing";
import VehiclePath, { type VehicleRoute } from "@/models/Vehicle/VehiclePath";

export default function AMR({ route }: { route?: VehicleRoute }) {
  const { scene } = useGLTF(amrUrl);

  const model = useMemo(() => {
    const model = scene.clone(true),
      bounds = new Box3().setFromObject(model);


    const center = bounds.getCenter(new Vector3());
    model.position.sub(new Vector3(center.x, bounds.min.y, center.z));

    return model;
  }, [scene]);

  const select = useContext(selectionContext)?.select;

  const emitters = useMemo(() => {
    const meshes = new Set<Mesh>();
    model.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material];
      if (
        materials.some(
          (material) =>
            material instanceof MeshStandardMaterial &&
            material.emissiveIntensity > 0 &&
            material.emissive.getHex() !== 0,
        )
      ) {
        object.userData.excludeFromInstancing = true;
        meshes.add(object);
      }
    });
    return meshes;
  }, [model]);

  useEffect(() => {
    if (!select) return;
    select((previous) => [...previous, ...emitters]);
    return () =>
      select((previous) =>
        previous.filter(
          (object) => !(object instanceof Mesh && emitters.has(object)),
        ),
      );
  }, [emitters, select]);

  useInstanceModel(model);
  return (
    <>
      <primitive object={model} />
      {route && <VehiclePath route={route} />}
    </>
  );
}

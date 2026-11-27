import { useMemo } from "react";
import { useGLTF } from "@/lib/three/gltfLoader";
import { flowArrows } from "@/models/Conveyor/conveyorTemplate";
import { railInOutLength, railInOutModel } from "@/models/Conveyor/glbConveyors";
import ConveyorBase from "@/models/Conveyor/ConveyorBase";
import { beltTop } from "@/models/Conveyor/conveyorGeometry";
import { useConveyorRole } from "@/models/Conveyor/useConveyorRole";

/** 입하/출하 straight: rail_in_out.glb at native scale/length (rail.glb when the asset is absent). */
export default function InOutConveyor({ url, length, id }: { url: string; length: number; id: string }) {
  const { scene } = useGLTF(url);
  const model = useMemo(() => railInOutModel(scene), [scene]);
  const role = useConveyorRole(id);
  // Straight belts flow along local +z (same as rail.glb belts / beltLocalPoint).
  const arrows = useMemo(() => { const native = railInOutLength(scene); return flowArrows(native, beltTop(model), role, (s) => ({ x: 0, z: s - native / 2, yaw: 0 })); }, [scene, model, role]);
  useMemo(() => { const native = railInOutLength(scene); if (Math.abs(native - length) > 0.01) console.warn(`[ConveyorBelt] conveyorLength ${length} ≠ rail_in_out.glb native ${native.toFixed(4)} m; model is not stretched`); }, [scene, length]);
  return <ConveyorBase model={model} arrows={arrows} />;
}

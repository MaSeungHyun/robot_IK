import { useMemo } from "react";
import { BoxGeometry, Mesh, MeshStandardMaterial } from "three";
import { snapCraneConveyorLength } from "@/constants/craneConveyor";
import { railConditionUrl } from "@/constants/modelAssets";
import { useGLTF } from "@/lib/three/gltfLoader";
import ConveyorBase from "@/models/Conveyor/ConveyorBase";
import { beltTop } from "@/models/Conveyor/conveyorGeometry";
import { buildCraneConveyor } from "@/models/Conveyor/craneConveyorModel";
import { flowArrows } from "@/models/Conveyor/conveyorTemplate";
import { useConveyorRole } from "@/models/Conveyor/useConveyorRole";

if (railConditionUrl) useGLTF.preload(railConditionUrl);

/** 플레이스홀더 폭 (m). GLB 가 없을 때만 쓰며, 암 구간 대략 폭이다. */
const FALLBACK_WIDTH = 1.68;
const fallbackMaterial = new MeshStandardMaterial({ color: "#8a8f96" });

function fallbackModel(length: number) {
  const mesh = new Mesh(new BoxGeometry(FALLBACK_WIDTH, 0.2, length), fallbackMaterial);
  mesh.position.y = 0.1;
  return mesh;
}

function CraneConveyorModel({ url, length, id }: { url: string; length: number; id: string }) {
  const { scene } = useGLTF(url);
  const L = snapCraneConveyorLength(length);
  const model = useMemo(() => buildCraneConveyor(scene, L), [scene, L]);
  const role = useConveyorRole(id);
  const arrows = useMemo(
    () => flowArrows(L, beltTop(model), role, (s) => ({ x: 0, z: s - L / 2, yaw: 0 })),
    [model, role, L],
  );
  return <ConveyorBase model={model} arrows={arrows} />;
}

/** 크레인 입·출고 컨베이어: rail_condition.glb 끝단+롤러를 0.1 m 단위 길이로 조립한다. */
export default function CraneConveyor({ length, id }: { length: number; id: string }) {
  const L = snapCraneConveyorLength(length);
  if (!railConditionUrl) {
    return <ConveyorBase model={fallbackModel(L)} arrows={flowArrows(L, 0.2, "box", (s) => ({ x: 0, z: s - L / 2, yaw: 0 }))} />;
  }
  return <CraneConveyorModel url={railConditionUrl} length={L} id={id} />;
}

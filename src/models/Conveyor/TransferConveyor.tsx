import { RAIL_CONFIG } from "@/constants/railTransfer";
import { railConditionUrl } from "@/constants/modelAssets";
import { useGLTF } from "@/lib/three/gltfLoader";
import { useClonedGlb } from "@/models/shared/useClonedGlb";

if (railConditionUrl) useGLTF.preload(railConditionUrl);

/**
 * Side-transfer (pallet distribution) conveyor, scene kind "rail": rail_condition.glb as authored (origin = rail centre
 * on the floor); a plain box when the GLB is missing. Pallets enter at the centre and roll out to either side.
 */
export default function TransferConveyor() {
  if (!railConditionUrl)
    return (
      <mesh position={[0, RAIL_CONFIG.point.y / 2, RAIL_CONFIG.centerZ]}>
        <boxGeometry args={[RAIL_CONFIG.halfLength * 2, RAIL_CONFIG.point.y, RAIL_CONFIG.halfWidth * 2]} />
        <meshStandardMaterial color="#8a8f96" />
      </mesh>
    );
  return <TransferConveyorModel url={railConditionUrl} />;
}

function TransferConveyorModel({ url }: { url: string }) {
  const model = useClonedGlb(url);
  return <primitive object={model} dispose={null} />;
}

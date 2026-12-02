import type { EquipmentKind } from "@/types/layout";
import ConveyorGhost from "@/viewport/editor/ConveyorGhost";
import GhostFallback from "@/viewport/editor/GhostFallback";
import ModelGhost from "@/viewport/editor/ModelGhost";
import ProceduralGhost from "@/viewport/editor/ProceduralGhost";
import { placementGhostKind, placementGhostUrl } from "@/viewport/editor/placementGhostUrl";
import { DOOR_CONFIG } from "@/constants/door";
import { palletUrl } from "@/constants/modelAssets";
import { serverAssetModelUrl } from "@/domain/server/serverAssetUrl";
import { useSceneStore } from "@/stores/useSceneStore";
import { AMR_DECK } from "@/constants/cycle";

export default function PlacementGhost({ kind }: { kind: EquipmentKind }) {
  const preset = useSceneStore((state) => state.pendingPreset);
  // AGV / Rack_m / AS/RS / crane use procedural meshes unless this card has its own (downloaded) GLB.
  const procedural = useSceneStore((state) =>
    kind === "amr" && state.pendingPreset?.amrRole === "agv" ? "agv"
      : kind === "rack" && state.pendingPreset?.rackType === "mobile" ? "rack-mobile"
        : kind === "rack" && state.pendingPreset?.rackType === "asrs" ? "rack-asrs"
          : kind === "crane" ? "crane" : null);
  const shuttle = kind === "amr" && preset?.amrRole === "shuttle";
  const downloaded = serverAssetModelUrl(preset?.serverAsset);
  const url = placementGhostUrl(kind, preset);
  const processKind = placementGhostKind(kind, preset);
  const useGlb = Boolean((downloaded || !procedural) && url && processKind);

  return (
    <group>
      {shuttle && (
        <group position={[0, AMR_DECK, 0]}>
          <ModelGhost kind="pallet" url={palletUrl} />
        </group>
      )}
      {kind === "conveyor" ? (
        <ConveyorGhost />
      ) : kind === "floor" ? (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.008, 0]}
          raycast={() => { }}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            color="#02dfef"
            transparent
            opacity={0.3}
            depthWrite={false}
           toneMapped={false} fog={false} />
        </mesh>
      ) : kind === "door" ? (
        <mesh position={[0, DOOR_CONFIG.height / 2, 0]} raycast={() => { }}>
          <boxGeometry args={[DOOR_CONFIG.width, DOOR_CONFIG.height, 0.1]} />
          <meshBasicMaterial color="#02dfef" transparent opacity={0.3} depthWrite={false}  toneMapped={false} fog={false} />
        </mesh>
      ) : kind === "dock" ? (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.008, 0]}
          raycast={() => { }}
        >
          <planeGeometry args={[1.3, 1.3]} />
          <meshBasicMaterial
            color="#02dfef"
            transparent
            opacity={0.35}
            depthWrite={false}
           toneMapped={false} fog={false} />
        </mesh>
      ) : useGlb && processKind && url ? (
        <ModelGhost kind={processKind} url={url} />
      ) : procedural ? (
        <ProceduralGhost kind={procedural} />
      ) : (
        <GhostFallback />
      )}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.012, 0]}
        raycast={() => { }}
      >
        <ringGeometry args={[0.12, 0.15, 32]} />
        <meshBasicMaterial
          color="#02dfef"
          transparent
          opacity={0.8}
          depthWrite={false}
         toneMapped={false} fog={false} />
      </mesh>
    </group>
  );
}
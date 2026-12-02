import { Scanner } from "@/models/Scanner";
import { VehicleModel } from "@/models/Vehicle";
import { useSceneStore } from "@/stores/useSceneStore";
import { ConveyorBelt, TransferConveyor, TransferLift } from "@/models/Conveyor";
import { Dock } from "@/models/Dock";
import { RackModel } from "@/models/Rack";
import { StackerCrane } from "@/models/StackerCrane";
import { AMR_DECK, CYCLE_CONFIG } from "@/constants/cycle";
import { STREAM_CONFIG } from "@/constants/simulation";
import { Door } from "@/models/Door";
import { Pallet } from "@/models/Pallet";
import { RobotPedestal, RobotPreview } from "@/models/Robot";
import { demoRobotArmUrl } from "@/constants/modelAssets";
import { Edges } from "@react-three/drei";
import { useServerAssetModelUrl, useServerAssetUnavailable } from "@/domain/server/serverAssetUrl";
import { footprint } from "@/domain/amr/navigation/layoutNavigation";
import { pedestalYawOffset } from "@/domain/layout/robotPedestals";
import { FloorRoom } from "@/models/Room";
import type { SceneEquipment } from "@/types/layout";
import { useLinkModeStore } from "@/stores/useLinkModeStore";
import ConveyorExtensionControls from "@/viewport/editor/ConveyorExtensionControls";
import ConveyorLengthHandles from "@/viewport/editor/ConveyorLengthHandles";

/**
 * 서버 에셋을 쓰는 설비인데 이 프로젝트에서 그 에셋을 쓸 수 없으면(유실·키 없음) 기본 모델로 바꿔 그리지 않고
 * 같은 자리에 자리 표시 상자만 둔다. 에셋을 받으면 그 자리에 모델이 다시 나타난다.
 */
export default function EquipmentModel({ object }: { object: SceneEquipment }) {
  const unavailable = useServerAssetUnavailable(useSceneStore((state) => state.settings[object.id]?.serverAsset));
  return unavailable ? <MissingAssetPlaceholder object={object} /> : <EquipmentModelBody object={object} />;
}

const PLACEHOLDER_HEIGHT = 1.4;

function MissingAssetPlaceholder({ object }: { object: SceneEquipment }) {
  const settings = useSceneStore((state) => state.settings[object.id]);
  const [width, depth] = footprint(object.kind, object, settings?.conveyorRole, settings);
  return (
    <mesh position={[0, PLACEHOLDER_HEIGHT / 2, 0]}>
      <boxGeometry args={[width, PLACEHOLDER_HEIGHT, depth]} />
      <meshBasicMaterial color="#ffb020" transparent opacity={0.12} depthWrite={false} />
      <Edges color="#ffb020" />
    </mesh>
  );
}

function EquipmentModelBody({ object }: { object: SceneEquipment }) {
  switch (object.kind) {
    case "robot":
      return <><EditorRobotPreview id={object.id} /><EditorRobotPedestal id={object.id} /></>;

    case "pallet":
      return <PalletModel id={object.id} />;

    case "conveyor":
      return (
        <>
          <ConveyorBelt entity={object} />
          <ConveyorExtensionControls entity={object} />
          <ConveyorLengthHandles entity={object} />
        </>
      );

    case "amr":
      return <VehicleModel id={object.id} />;

    case "scanner":
      return (
        <>
          <Scanner entity={object} />
          <ConveyorExtensionControls entity={object} />
        </>
      );

    case "dock":
      return <DockModel id={object.id} />;

    case "rack":
      return <RackModel id={object.id} />;

    case "floor":
      return <EditorFloor object={object} />;

    case "door":
      return <Door id={object.id} />;

    case "rail":
      return <TransferConveyor />;

    case "transfer":
      return <TransferLift />;

    case "crane":
      return <StackerCrane id={object.id} />;

  }
}

function EditorRobotPreview({ id }: { id: string }) {
  const demo = useSceneStore((state) => state.settings[id]?.robotModel === "demo");
  // 이 프로젝트에 받은 서버 로봇암이면 그 GLB 를 쓰고, 아직 안 받았으면 기본 모델로 보인다
  const serverAsset = useSceneStore((state) => state.settings[id]?.serverAsset);
  const downloaded = useServerAssetModelUrl(serverAsset);
  return <RobotPreview modelUrl={downloaded ?? (demo ? demoRobotArmUrl : undefined)} serverAsset={downloaded ? serverAsset : undefined} />;
}

/** Floors, walls and roof are not link targets: they ignore pointer rays while link mode is on. */
function EditorRobotPedestal({ id }: { id: string }) {
  const kind = useSceneStore((state) => state.settings[id]?.robotPedestal);
  const yaw = useSceneStore((state) => pedestalYawOffset(state.settings[id]));
  return kind && kind !== "none" ? <group rotation={[0, yaw, 0]}><RobotPedestal kind={kind} /></group> : null;
}

function EditorFloor({ object }: { object: SceneEquipment }) {
  const linking = useLinkModeStore((state) => state.active);
  return <FloorRoom {...(object.floor ?? { width: 1, depth: 1, wallHeight: 0 })} interactive={!linking} pose={object} />;
}

/** A pallet mounted on a shuttle AMR (mountedOn) sits on the AMR's AMR_point seat. */
function PalletModel({ id }: { id: string }) {
  const mounted = useSceneStore((state) => Boolean(state.settings[id]?.mountedOn));
  return mounted ? <group position={[0, AMR_DECK, 0]}><Pallet /></group> : <Pallet />;
}

/** 빈 팔레트 적치장 (dockRole "palletSource"): previews the initial stack Play places on it (CYCLE_CONFIG.sourceStack). */
function DockModel({ id }: { id: string }) {
  const source = useSceneStore((state) => state.settings[id]?.dockRole === "palletSource");
  return (
    <>
      <Dock id={id} />
      {source && Array.from({ length: CYCLE_CONFIG.sourceStack }, (_, i) => <Pallet key={i} position={[0, i * STREAM_CONFIG.palletHeight, 0]} />)}
    </>
  );
}

import { useMemo } from "react";
import Scanner from "@/models/Scanner/Scanner";
import AMR from "@/models/AMR/AMR";
import ForkliftModel from "@/models/Forklift/ForkliftModel";
import { useSceneStore } from "@/stores/useSceneStore";
import ConveyorBelt from "@/models/Conveyor/ConveyorBelt";
import Dock from "@/models/Dock/Dock";
import Rack from "@/models/Rack/Rack";
import RackAsrs from "@/models/Rack/RackAsrs";
import StackerCrane from "@/models/StackerCrane/StackerCrane";
import { AMR_DECK, CYCLE_CONFIG } from "@/constants/cycle";
import { STREAM_CONFIG } from "@/constants/simulation";
import { AgvBody, RackMobile } from "@/models/Rack/RackMobile";
import Door from "@/models/Door/Door";
import { Rail, Transfer } from "@/models/Rail/RailTransfer";
import Pallet from "@/models/Pallet/index";
import RobotPreview from "@/models/Robot/RobotPreview";
import RobotPedestal from "@/models/Robot/RobotPedestal";
import { pedestalYawOffset } from "@/domain/layout/robotPedestals";
import FloorRoom from "@/models/Room/FloorRoom";
import { createRollerTopModel } from "@/lib/three/cycleModels";
import { isForkliftRole, type SceneEquipment } from "@/types/layout";
import { useLinkModeStore } from "@/stores/useLinkModeStore";
import ConveyorExtensionControls from "@/viewport/editor/ConveyorExtensionControls";

export default function EquipmentModel({ object }: { object: SceneEquipment }) {
  switch (object.kind) {
    case "robot":
      return <><RobotPreview /><EditorRobotPedestal id={object.id} /></>;

    case "pallet":
      return <PalletModel id={object.id} />;

    case "conveyor":
      return (
        <>
          <ConveyorBelt entity={object} />
          <ConveyorExtensionControls entity={object} />
        </>
      );

    case "amr":
      return <AMRModel id={object.id} />;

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
      return <Rail />;

    case "transfer":
      return <Transfer />;

    case "crane":
      return <StackerCrane id={object.id} />;

  }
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

/** Forklift-role AMRs show the forklift model; AGV-role AMRs the lifting AGV. */
function RollerTop() {
  const model = useMemo(() => createRollerTopModel(), []);
  return <primitive object={model} />;
}

function AMRModel({ id }: { id: string }) {
  const role = useSceneStore((state) => state.settings[id]?.amrRole);
  if (isForkliftRole(role)) return <ForkliftModel />;
  if (role === "agv") return <AgvBody />;
  return role === "ship" ? <><AMR /><RollerTop /></> : <AMR />;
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

/** Rack_m (rackType "mobile") and the AS/RS rack (rackType "asrs") are their own models, distinct from Rack.glb. */
function RackModel({ id }: { id: string }) {
  const type = useSceneStore((state) => state.settings[id]?.rackType);
  if (type === "asrs") return <RackAsrs id={id} />;
  return type === "mobile" ? <RackMobile /> : <Rack />;
}

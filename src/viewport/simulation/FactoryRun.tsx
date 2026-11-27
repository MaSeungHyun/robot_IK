import { FloorRoom } from "@/models/Room";
import { useEffect } from "react";
import { clickBox, clickEquipment, inspectEquipment, playHover, resetCursor } from "@/viewport/selection/inspectEquipment";
import { Scanner } from "@/models/Scanner";
import type { ThreeEvent } from "@react-three/fiber";
import { cargoBoxId, sceneOwner } from "@/viewport/scene/sceneOwner";
import FactoryArm from "@/viewport/simulation/FactoryArm";
import useFactoryRuntime from "@/viewport/simulation/useFactoryRuntime";
import type { SimulatorRunProps } from "@/viewport/simulation/types";
import { AMR, Forklift, VehicleCarrier } from "@/models/Vehicle";
import { ConveyorBelt, TransferConveyor, TransferLift } from "@/models/Conveyor";
import { Dock } from "@/models/Dock";
import { Rack, RackAsrs } from "@/models/Rack";
import { StackerCrane } from "@/models/StackerCrane";
import { Door } from "@/models/Door";
import CycleVehicleView from "@/viewport/simulation/CycleVehicleView";

// Play mode: a click opens the object's Details (see clickEquipment).
const handleEquipmentSelect = clickEquipment;

function handleCargoSelect(event: ThreeEvent<MouseEvent>, inspect = false) {
  const box = cargoBoxId(event.object);
  if (box) {
    if (!inspect) clickBox(event, box);
    return;
  }
  const id = sceneOwner(event.object);
  if (!id) return;

  if (inspect) inspectEquipment(event, id);
  else handleEquipmentSelect(event, id);
}

export default function FactoryRun(props: SimulatorRunProps) {
  const { world, objects, settings } = useFactoryRuntime(props);
  useEffect(() => resetCursor, []);
  // Rack_m is owned by the pallet cycle (drawn below with its own id), never as a Rack.glb static rack.
  const cycleRacks = new Set(world.cycle?.rackViews.map((view) => view.id) ?? []);
  const staticObjects = objects.filter((object) => object.kind === "conveyor" || object.kind === "dock" || (object.kind === "rack" && !cycleRacks.has(object.id)) || object.kind === "scanner" || object.kind === "floor" || object.kind === "door" || object.kind === "rail" || object.kind === "transfer" || object.kind === "crane");

  return (
    <>
      <primitive object={world.root} {...playHover} onClick={(event: ThreeEvent<MouseEvent>) => handleCargoSelect(event)} onDoubleClick={(event: ThreeEvent<MouseEvent>) => handleCargoSelect(event, true)} />

      {world.robots.map((robot) => (
        <FactoryArm
          key={robot.object.id}
          robot={robot}
          world={world}
          running={props.running}
          transferMode={props.transferMode}
          settings={settings[robot.object.id]}
        />
      ))}

      {world.agents.map((agent) => (
        <VehicleCarrier key={agent.object.id} id={agent.object.id} carrier={agent.dispatch.carrier}>
          <AMR route={agent.dispatch} />
        </VehicleCarrier>
      ))}

      {world.forkliftAgents.map((agent) => <Forklift key={agent.object.id} id={agent.object.id} controller={agent.controller} />)}

      {/* Pallet-cycle vehicles (shuttle AMR, AGV, cycle forklift) are owned by world.cycle, not agents/forkliftAgents. */}
      {world.cycle?.views.map((view) => <CycleVehicleView key={view.id} {...view} />)}
      {world.cycle?.rackViews.map((view) => (
        <primitive
          key={view.id}
          object={view.group}
          {...playHover}
          onClick={(event: ThreeEvent<MouseEvent>) => handleEquipmentSelect(event, view.id)}
          onDoubleClick={(event: ThreeEvent<MouseEvent>) => inspectEquipment(event, view.id)}
        />
      ))}

      {staticObjects.map((object) => object.kind === "floor" ? (
        // Floors/walls are scenery while simulating: not selectable, hoverable or trackable.
        <group key={object.id} position={[object.x, 0, object.z]} rotation={[0, object.yaw, 0]}>
          <FloorRoom {...(object.floor ?? { width: 1, depth: 1, wallHeight: 0 })} interactive={false} pose={object} />
        </group>
      ) : (
        <group
          key={object.id}
          // Racks, docks and conveyors never move while running (scanners and doors animate, so they stay dynamic).
          userData={{ sceneId: object.id, instanceStatic: object.kind !== "scanner" && object.kind !== "door" && object.kind !== "transfer" && object.kind !== "crane" }}
          position={[object.x, 0, object.z]}
          rotation={[0, object.yaw, 0]}
          {...playHover}
          onClick={(event) => handleEquipmentSelect(event, object.id)}
          onDoubleClick={(event) => inspectEquipment(event, object.id)}
        >
          {object.kind === "conveyor" ? <ConveyorBelt entity={object} /> : object.kind === "scanner" ? <Scanner entity={object} inspection={world.inspection} /> : object.kind === "rack" ? (settings[object.id]?.rackType === "asrs" ? <RackAsrs id={object.id} /> : <Rack />) : object.kind === "crane" ? <StackerCrane id={object.id} /> : object.kind === "door" ? <Door id={object.id} simOpening={() => world.doorOpening(object.id)} /> : object.kind === "rail" ? <TransferConveyor /> : object.kind === "transfer" ? <TransferLift view={() => world.transferView(object.id)} /> : <Dock id={object.id} />}
        </group>
      ))}
    </>
  );
}

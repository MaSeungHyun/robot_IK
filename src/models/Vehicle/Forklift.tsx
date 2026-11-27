import VehiclePath from "@/models/Vehicle/VehiclePath";
import VehicleCarrier from "@/models/Vehicle/VehicleCarrier";
import ForkliftModel from "@/models/Vehicle/ForkliftModel";
import type { ForkliftController } from "@/domain/amr/ForkliftController";

/**
 * Forklift driven by ForkliftController. The carrier is moved by the simulator; the controller's
 * fork group (a child of the carrier) carries the pallet, and the model's fork node follows its height.
 */
export default function Forklift({ id, controller }: { id: string; controller: ForkliftController }) {
  return (
    <VehicleCarrier id={id} carrier={controller.carrier}>
      <ForkliftModel fork={controller.fork} />
      <VehiclePath route={controller} />
    </VehicleCarrier>
  );
}

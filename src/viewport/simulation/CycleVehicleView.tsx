import { AMR, ForkliftModel, VehicleCarrier, VehiclePath } from "@/models/Vehicle";
import type { CycleVehicle } from "@/domain/cycle/CycleVehicle";

type Props = { id: string; kind: "shuttle" | "agv" | "forklift"; vehicle: CycleVehicle };

/** Pallet-cycle vehicle: the carrier (moved by PalletCycle) plus its GLB body; the AGV body is procedural (already on the carrier). */
export default function CycleVehicleView({ id, kind, vehicle }: Props) {
  return (
    <VehicleCarrier id={id} carrier={vehicle.carrier}>
      {kind === "shuttle" && <AMR />}
      {kind === "forklift" && <ForkliftModel fork={vehicle.fork ?? undefined} />}
      <VehiclePath route={vehicle} />
    </VehicleCarrier>
  );
}

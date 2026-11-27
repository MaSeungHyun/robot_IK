import type { ReactNode } from "react";
import type { Object3D } from "three";
import type { ThreeEvent } from "@react-three/fiber";
import { minimapLive } from "@/viewport/minimap/minimapBridge";
import { clickEquipment, inspectEquipment, playHover } from "@/viewport/selection/inspectEquipment";

type Props = { id: string; carrier: Object3D; children?: ReactNode };

/**
 * Shared Play-mode shell of every moving vehicle: the simulator-owned carrier (moved by its controller), tracked on the
 * minimap, hoverable, click = Details, double-click = inspect. The vehicle body and route line go inside as children.
 */
export default function VehicleCarrier({ id, carrier, children }: Props) {
  return (
    <primitive
      object={carrier}
      ref={(object: Object3D | null) => {
        if (object) minimapLive.set(id, object);
        else minimapLive.delete(id);
      }}
      {...playHover}
      onClick={(event: ThreeEvent<MouseEvent>) => clickEquipment(event, id)}
      onDoubleClick={(event: ThreeEvent<MouseEvent>) => inspectEquipment(event, id)}
    >
      {children}
    </primitive>
  );
}

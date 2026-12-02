import { AGV_MODEL, RACK_M_MODEL } from "@/constants/cycle";
import { CRANE_DEFAULTS } from "@/constants/crane";
import { DOOR_CONFIG } from "@/constants/door";
import { MODEL_FOOTPRINT } from "@/constants/footprints";
import { CONVEYOR_LAYOUT as BELT } from "@/constants/conveyorLayoutConfig";
import { FORKLIFT_MODEL } from "@/constants/modelPoints.generated";
import { RACK_CONFIG } from "@/constants/rack";
import { RAIL_CONFIG, TRANSFER_CONFIG } from "@/constants/railTransfer";
import { STREAM_CONFIG } from "@/constants/simulation";
import { SCAN_TUNNEL } from "@/domain/conveyor/scanTunnel";
import { isStraightBelt, straightLength, type BeltShape } from "@/domain/conveyor/conveyorLayout";
import { asrsFootprint } from "@/domain/rack/asrsLayout";
import { getServerAssetBounds, serverAssetBoundsKey } from "@/domain/server/serverAssetBounds";
import { isForkliftRole, type ConveyorRole, type EquipmentKind, type EquipmentSettings, type FloorSize } from "@/types/layout";

type FootprintPose = BeltShape & { floor?: FloorSize };

const extent = (min: number, max: number) => 2 * Math.max(Math.abs(min), Math.abs(max));

/** Forklift.glb body + tines, origin-centred (forward = +Z). */
export function forkliftFootprint(): [number, number] {
  const b = FORKLIFT_MODEL;
  const minX = Math.min(b.bodyMin[0], b.fork[0] + b.forkMin[0]);
  const maxX = Math.max(b.bodyMax[0], b.fork[0] + b.forkMax[0]);
  const minZ = Math.min(b.bodyMin[2], b.fork[2] + b.forkMin[2]);
  const maxZ = Math.max(b.bodyMax[2], b.fork[2] + b.forkMax[2]);
  return [extent(minX, maxX), extent(minZ, maxZ)];
}

function railFootprint(): [number, number] {
  const z0 = RAIL_CONFIG.centerZ - RAIL_CONFIG.halfWidth;
  const z1 = RAIL_CONFIG.centerZ + RAIL_CONFIG.halfWidth;
  return [RAIL_CONFIG.halfLength * 2, extent(z0, z1)];
}

function transferFootprint(): [number, number] {
  const f = TRANSFER_CONFIG.footprint;
  return [extent(f.minX, f.maxX), extent(f.minZ, f.maxZ)];
}

function builtInFootprint(
  kind: EquipmentKind,
  pose: FootprintPose | undefined,
  settings: EquipmentSettings | undefined,
  role: ConveyorRole | undefined,
): [number, number] {
  switch (kind) {
    case "conveyor":
      return [BELT.width, pose && isStraightBelt(pose) ? straightLength(pose, role ?? settings?.conveyorRole) : BELT.length];
    case "scanner":
      return [SCAN_TUNNEL.width, SCAN_TUNNEL.length];
    case "pallet":
      return [STREAM_CONFIG.palletWidth, STREAM_CONFIG.palletDepth];
    case "dock":
      return MODEL_FOOTPRINT.dock;
    case "rack":
      if (settings?.rackType === "mobile") return [RACK_M_MODEL.width, RACK_M_MODEL.depth];
      if (settings?.rackType === "asrs") return asrsFootprint(settings);
      return RACK_CONFIG.footprint;
    case "amr":
      if (isForkliftRole(settings?.amrRole)) return forkliftFootprint();
      if (settings?.amrRole === "agv") return [AGV_MODEL.width, AGV_MODEL.length];
      return MODEL_FOOTPRINT.amr;
    case "robot":
      return MODEL_FOOTPRINT.robot;
    case "door":
      return [settings?.doorWidth ?? DOOR_CONFIG.width, DOOR_CONFIG.frameDepth];
    case "rail":
      return railFootprint();
    case "transfer":
      return transferFootprint();
    case "crane":
      return [2, settings?.craneRailLength ?? CRANE_DEFAULTS.railLength];
    case "floor":
      return pose?.floor ? [pose.floor.width, pose.floor.depth] : [0, 0];
    default:
      return MODEL_FOOTPRINT.robot;
  }
}

/**
 * Floor footprint [local X width, local Z depth] about the object origin.
 * Uses per-instance settings (rack bays, crane rail, door width, vehicle role, conveyor length)
 * and, when a downloaded GLB has been measured, that cached size — except for conveyors, AS/RS racks
 * and cranes, whose size is driven by layout parameters rather than the authored mesh.
 */
export function equipmentFootprint(
  kind: EquipmentKind,
  pose?: FootprintPose,
  settings?: EquipmentSettings,
  role?: ConveyorRole,
): [number, number] {
  const sized = builtInFootprint(kind, pose, settings, role);
  const parametric = kind === "conveyor" || kind === "crane" || (kind === "rack" && settings?.rackType === "asrs");
  if (parametric) return sized;
  const cached = getServerAssetBounds(serverAssetBoundsKey(settings?.serverAsset));
  return cached ?? sized;
}

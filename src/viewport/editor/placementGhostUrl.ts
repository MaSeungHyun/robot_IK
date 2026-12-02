import { serverAssetModelUrl } from "@/domain/server/serverAssetUrl";
import {
  amrUrl,
  demoRobotArmUrl,
  forkliftUrl,
  palletUrl,
  rackUrl,
  railConditionUrl,
  robotArmUrl,
  scanTunnelUrl,
  transferForkliftUrl,
} from "@/constants/modelAssets";
import { isForkliftRole, type EquipmentKind, type EquipmentSettings } from "@/types/layout";
import type { GhostModelKind } from "@/viewport/editor/ghostModels";

/**
 * How to process the GLB so the ghost matches the placed object
 * (home pose, scanner assembly, AMR floor-centering, or as-authored pivot).
 */
export function placementGhostKind(
  kind: EquipmentKind,
  preset: Partial<EquipmentSettings> | null | undefined,
): GhostModelKind | null {
  if (kind === "robot") return "robot";
  if (kind === "pallet") return "pallet";
  if (kind === "scanner") return "scanner";
  if (kind === "rail") return "rail";
  if (kind === "transfer") return "transfer";
  if (kind === "crane") return "crane";
  if (kind === "rack") {
    if (preset?.rackType === "mobile") return "mobile";
    if (preset?.rackType === "asrs") return "asrs";
    return "rack";
  }
  if (kind === "amr") {
    if (isForkliftRole(preset?.amrRole)) return "forklift";
    if (preset?.amrRole === "agv") return "agv";
    return "amr";
  }
  return null;
}

/**
 * GLB URL for the placement ghost of this card.
 * A downloaded server asset always wins; otherwise the built-in (or demo) model for that kind/role.
 * Undefined means no GLB — use the procedural placeholder, or a conveyor/floor/door/dock ghost.
 */
export function placementGhostUrl(
  kind: EquipmentKind,
  preset: Partial<EquipmentSettings> | null | undefined,
): string | undefined {
  const downloaded = serverAssetModelUrl(preset?.serverAsset);
  if (downloaded) return downloaded;
  switch (kind) {
    case "robot":
      return preset?.robotModel === "demo" ? demoRobotArmUrl ?? robotArmUrl : robotArmUrl;
    case "pallet":
      return palletUrl;
    case "scanner":
      return scanTunnelUrl;
    case "rack":
      // Mobile / AS/RS built-ins stay procedural (createAgv-style wrappers or parametrics) unless a server GLB is set.
      if (preset?.rackType === "mobile" || preset?.rackType === "asrs") return undefined;
      return rackUrl;
    case "amr":
      if (isForkliftRole(preset?.amrRole)) return forkliftUrl;
      if (preset?.amrRole === "agv") return undefined;
      return amrUrl;
    case "rail":
      return railConditionUrl;
    case "transfer":
      return transferForkliftUrl;
    case "crane":
      return undefined;
    default:
      return undefined;
  }
}

/** Remount key: a new card's URL must not reuse the previous kind's ghost or a failed ErrorBoundary. */
export function placementGhostKey(
  kind: EquipmentKind,
  preset: Partial<EquipmentSettings> | null | undefined,
): string {
  const url = placementGhostUrl(kind, preset) ?? "";
  const role = [
    preset?.rackType ?? "",
    preset?.amrRole ?? "",
    preset?.robotModel ?? "",
    preset?.conveyorRole ?? "",
    preset?.serverAsset ? `${preset.serverAsset.id}@${preset.serverAsset.version}` : "",
  ].join(":");
  return `${kind}|${url}|${role}`;
}
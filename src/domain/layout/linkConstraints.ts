import { isForkliftRole, type EquipmentSettings, type SceneEquipment } from "@/types/layout";
import { linkTypeFor, type LinkType, type SceneLink } from "@/types/links";

type Scene = {
  objects: readonly SceneEquipment[];
  settings: Record<string, EquipmentSettings | undefined>;
  links?: readonly SceneLink[];
};

const roleOf = (id: string, settings: Scene["settings"]) => settings[id]?.amrRole;
const isFork = (id: string, settings: Scene["settings"]) => isForkliftRole(roleOf(id, settings));
const isAgv = (id: string, settings: Scene["settings"]) => roleOf(id, settings) === "agv";
const isShip = (id: string, settings: Scene["settings"]) => roleOf(id, settings) === "ship";
const isMobileRack = (id: string, settings: Scene["settings"]) => settings[id]?.rackType === "mobile";
const isAsrsRack = (id: string, settings: Scene["settings"]) => settings[id]?.rackType === "asrs";
const conveyorRoleOf = (id: string, settings: Scene["settings"]) => settings[id]?.conveyorRole;
/** Pallet / shuttle AMR (and ship where pickup/deliver allow): not forklift, not AGV. */
const isPalletAmr = (id: string, settings: Scene["settings"]) =>
  !isFork(id, settings) && !isAgv(id, settings);

/** True when this conveyor is linked to a stacker crane as infeed or outfeed. */
export function isCraneLinkedConveyor(id: string, links: readonly SceneLink[] | undefined) {
  return (links ?? []).some(
    (link) => (link.type === "craneInfeed" && link.from === id) || (link.type === "craneOutfeed" && link.to === id),
  );
}

/**
 * Role-aware link check on top of LINK_RULES kinds.
 * - AGV `store` → 이동식 랙만
 * - `emptyReturn` amr→amr → 일반/셔틀 AMR → 지게차만
 * - `deliver`/`feed`/`pickup` 대상에서 지게차·AGV 제외
 * - `collect` → 지게차만, `handoff` → 출하 AMR만
 * - 크레인: inbound 컨베이어 `craneInfeed`, outbound 컨베이어 `craneOutfeed`, `aisle` → AS/RS 랙만
 * - AS/RS 랙은 크레인만 넣고 뺀다: 지게차 `store`·AMR `deliver` 는 받지 않는다
 */
export function isSceneLinkAllowed(
  link: { type: LinkType; from: string; to: string },
  { objects, settings, links }: Scene,
): boolean {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const from = byId.get(link.from), to = byId.get(link.to);
  if (!from || !to) return false;
  if (linkTypeFor(from.kind, to.kind) !== link.type) return false;

  switch (link.type) {
    case "emptyReturn":
      if (from.kind !== "amr") return false;
      if (isAgv(from.id, settings)) return false;
      if (to.kind === "dock") return true;
      return to.kind === "amr" && isPalletAmr(from.id, settings) && isFork(to.id, settings);
    case "craneInfeed":
      return conveyorRoleOf(from.id, settings) === "inbound";
    case "craneOutfeed":
      return conveyorRoleOf(to.id, settings) === "outbound";
    case "aisle":
      return isAsrsRack(to.id, settings);
    case "store":
      if (from.kind !== "amr" || to.kind !== "rack") return false;
      if (isAsrsRack(to.id, settings)) return false;
      if (isAgv(from.id, settings)) return isMobileRack(to.id, settings);
      return isFork(from.id, settings);
    case "deliver":
      if (to.kind === "rack" && isAsrsRack(to.id, settings)) return false;
      if (to.kind === "amr") return isPalletAmr(to.id, settings);
      return true;
    case "feed":
      if (to.kind === "amr") return isPalletAmr(to.id, settings);
      return true;
    case "pickup":
      if (from.kind === "amr") return isPalletAmr(from.id, settings) || isShip(from.id, settings);
      return true;
    case "collect":
      if (to.kind === "amr") return isFork(to.id, settings);
      return to.kind === "dock";
    case "handoff": {
      if (!(from.kind === "amr" && isShip(from.id, settings) && to.kind === "conveyor")) return false;
      const role = conveyorRoleOf(to.id, settings);
      const craneLinked = isCraneLinkedConveyor(to.id, links);
      if (role === "outbound" && !craneLinked) return true;
      if (role === "inbound" && craneLinked) return true;
      return false;
    }
    default:
      return true;
  }
}

/** Drop links that fail kind or role rules (role change / template load). */
export function pruneInvalidLinks(links: readonly SceneLink[], scene: Scene): SceneLink[] {
  return links.filter((link) => isSceneLinkAllowed(link, { ...scene, links }));
}

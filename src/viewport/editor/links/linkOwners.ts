import { resolveLink, type SceneLink } from "@/types/links";
import { isForkliftRole, type EquipmentSettings, type SceneEquipment } from "@/types/layout";
import { isSceneLinkAllowed } from "@/domain/layout/linkConstraints";

/**
 * A pallet mounted on an AMR (settings.mountedOn) is not linkable on its own: the AMR owns its links. The stored link
 * still names the pallet (e.g. `deliver` pallet -> dock, which the simulator reads), but every editor surface shows and
 * edits it through the AMR. Unmounted pallets keep their own links.
 */
type Scene = { objects: readonly SceneEquipment[]; settings: Record<string, EquipmentSettings | undefined>; links?: readonly SceneLink[] };

export function mountedCarrier(id: string, { objects, settings }: Scene) {
  const on = settings[id]?.mountedOn;
  return on && objects.some((o) => o.id === on && o.kind === "amr") ? on : null;
}

/** The equipment that shows/edits `id`'s links: the carrying AMR for a mounted pallet, otherwise itself. */
export function linkOwner(id: string, scene: Scene) {
  return mountedCarrier(id, scene) ?? id;
}

/** Ids whose links `id` owns: itself plus the pallets mounted on it. */
export function ownedLinkEnds(id: string, scene: Scene) {
  return [id, ...scene.objects.filter((o) => o.kind === "pallet" && mountedCarrier(o.id, scene) === id).map((o) => o.id)];
}

/** Link between two owners (either may act through its mounted pallet), or null. */
export function resolveOwnedLink(a: SceneEquipment, b: SceneEquipment, scene: Scene) {
  const byId = new Map(scene.objects.map((o) => [o.id, o]));
  for (const x of ownedLinkEnds(a.id, scene))
    for (const y of ownedLinkEnds(b.id, scene)) {
      if (x === y || linkOwner(x, scene) === linkOwner(y, scene)) continue;
      const link = orientCranePort(orientHandoff(orientEmptyReturn(resolveLink(byId.get(x)!, byId.get(y)!), byId, scene), byId, scene), byId, scene);
      if (link && isSceneLinkAllowed(link, scene)) return link;
    }
  return null;
}

/** Ship AMR ↔ outbound conveyor is always 출하 (AMR → conveyor), whichever end was picked first. */
function orientHandoff<L extends { type: string; from: string; to: string }>(link: L | null, byId: Map<string, SceneEquipment>, { settings }: Scene): L | null {
  if (!link || (link.type !== "feed" && link.type !== "handoff")) return link;
  const ends = [byId.get(link.from), byId.get(link.to)];
  const amr = ends.find((o) => o?.kind === "amr" && settings[o.id]?.amrRole === "ship");
  const belt = ends.find((o) => o?.kind === "conveyor" && settings[o.id]?.conveyorRole === "outbound");
  if (!amr || !belt) return link;
  return { ...link, type: "handoff", from: amr.id, to: belt.id };
}

/** Conveyor ↔ stacker crane: inbound = craneInfeed (conveyor → crane), outbound = craneOutfeed (crane → conveyor). */
function orientCranePort<L extends { type: string; from: string; to: string }>(link: L | null, byId: Map<string, SceneEquipment>, { settings }: Scene): L | null {
  if (!link || (link.type !== "craneInfeed" && link.type !== "craneOutfeed")) return link;
  const ends = [byId.get(link.from), byId.get(link.to)];
  const crane = ends.find((o) => o?.kind === "crane");
  const belt = ends.find((o) => o?.kind === "conveyor");
  if (!crane || !belt) return null;
  const role = settings[belt.id]?.conveyorRole;
  if (role === "inbound") return { ...link, type: "craneInfeed", from: belt.id, to: crane.id };
  if (role === "outbound") return { ...link, type: "craneOutfeed", from: crane.id, to: belt.id };
  return null;
}

/** emptyReturn between two AMRs: always plain AMR → forklift (pick order does not matter); two forklifts / two AMRs: no link. */
function orientEmptyReturn<L extends { type: string; from: string; to: string }>(link: L | null, byId: Map<string, SceneEquipment>, { settings }: Scene): L | null {
  const fork = (id: string) => isForkliftRole(settings[id]?.amrRole);
  const agv = (id: string) => settings[id]?.amrRole === "agv";
  const mobile = (id: string) => settings[id]?.rackType === "mobile";
  // 담당 랙: forklift → 고정/이동식, AGV → 이동식 Rack_m only.
  if (link?.type === "store") {
    const oriented = fork(link.from) || agv(link.from)
      ? link
      : fork(link.to) || agv(link.to)
        ? { ...link, from: link.to, to: link.from }
        : null;
    if (!oriented) return null;
    if (agv(oriented.from) && !mobile(oriented.to)) return null;
    if (!fork(oriented.from) && !agv(oriented.from)) return null;
    return oriented;
  }
  // 빈 팔레트 회수 (lift): only a forklift (or palletSource dock) collects from a Transfer_Forklift.
  if (link?.type === "collect") return byId.get(link.to)?.kind !== "amr" || fork(link.to) ? link : null;
  if (!link || link.type !== "emptyReturn" || byId.get(link.to)?.kind !== "amr") return link;
  if (fork(link.to) && !fork(link.from)) return link;
  if (fork(link.from) && !fork(link.to)) return { ...link, from: link.to, to: link.from };
  return null;
}

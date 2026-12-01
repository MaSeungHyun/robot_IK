import type { EquipmentSettings, SceneEquipment } from "@/types/layout";
import { applyArrayPose, arrayGroupMembers, arrayModifierFor, ownerOfModifier, planArray, setOriginModifier } from "@/domain/layout/arrayGroup";
import { inletFixedCenter } from "@/domain/conveyor/conveyorLayout";

const almost = (a: number, b: number) => Math.abs(a - b) < 1e-8;

function sameBelt(a: SceneEquipment, b: SceneEquipment) {
  return almost(a.x, b.x) && almost(a.z, b.z) && almost(a.yaw, b.yaw)
    && almost(a.conveyorLength ?? 0, b.conveyorLength ?? 0)
    && almost(a.elevation ?? 0, b.elevation ?? 0);
}

/**
 * Apply a snapped conveyor length in one step.
 * The inlet (path distance 0) stays fixed in world space, unless `pose` is given and `id` is the
 * array origin (end-handle drag). Length is copied to every enabled array member and spacing is re-planned.
 * Editing a member applies the same length through the origin (origin inlet stays fixed).
 */
export function applyConveyorLengthChange(
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings>,
  id: string,
  nextLength: number,
  pose?: { x: number; z: number },
): { objects: SceneEquipment[]; settings: Record<string, EquipmentSettings> } | null {
  const object = objects.find((entry) => entry.id === id);
  if (object?.kind !== "conveyor") return null;

  const attached = arrayModifierFor(id, objects, settings);
  const origin = attached ? (ownerOfModifier(objects, settings, attached.id)?.object ?? object) : object;
  const role = settings[origin.id]?.conveyorRole;
  const useDragPose = origin.id === id && pose !== undefined;
  const center = useDragPose ? { x: pose.x, z: pose.z } : inletFixedCenter(origin, nextLength, role);
  const originNext: SceneEquipment = { ...origin, conveyorLength: nextLength, x: center.x, z: center.z };

  const members = attached ? arrayGroupMembers(objects, settings, attached.id) : [];
  const enabledGroup = !!attached && attached.enabled !== false && members.length > 0;
  const affected = new Set<string>([origin.id]);
  if (enabledGroup) for (const entry of members) affected.add(entry.object.id);

  let nextObjects = objects.map((entry) => {
    if (entry.id === origin.id) return originNext;
    if (affected.has(entry.id) && entry.kind === "conveyor") return { ...entry, conveyorLength: nextLength };
    return entry;
  });

  let nextSettings = settings;
  if (attached) {
    const originPose = { x: originNext.x, z: originNext.z, yaw: originNext.yaw, y: originNext.elevation ?? 0 };
    const cachedMembers = attached.cachedMembers?.map((entry) =>
      entry.object.kind === "conveyor"
        ? { ...entry, object: { ...entry.object, conveyorLength: nextLength } }
        : entry,
    );
    nextSettings = {
      ...settings,
      [origin.id]: setOriginModifier(settings[origin.id], { ...attached, origin: originPose, cachedMembers }),
    };
  }

  if (enabledGroup) {
    const plan = planArray(nextObjects, nextSettings, origin.id, {});
    if (plan && !plan.ungroup) {
      nextObjects = nextObjects.map((entry) => {
        const item = plan.keep.find((keep) => keep.id === entry.id);
        if (!item) return entry;
        const posed = applyArrayPose(entry, item.pose);
        return posed.kind === "conveyor" ? { ...posed, conveyorLength: nextLength } : posed;
      });
      nextSettings = { ...nextSettings, [plan.leaderId]: setOriginModifier(nextSettings[plan.leaderId], plan.meta) };
    }
  }

  const objectsChanged = !objects.every((entry) => {
    const next = nextObjects.find((item) => item.id === entry.id);
    return next ? sameBelt(entry, next) : false;
  }) || objects.length !== nextObjects.length;
  if (!objectsChanged && nextSettings === settings) return null;
  if (!objectsChanged) {
    const before = settings[origin.id]?.modifiers?.find((entry) => entry.type === "array");
    const after = nextSettings[origin.id]?.modifiers?.find((entry) => entry.type === "array");
    if (before === after) return null;
    const sameOrigin = !!before?.origin && !!after?.origin
      && almost(before.origin.x, after.origin.x) && almost(before.origin.z, after.origin.z)
      && almost(before.origin.yaw, after.origin.yaw) && almost(before.origin.y ?? 0, after.origin.y ?? 0);
    const sameCache = (before?.cachedMembers ?? []) === (after?.cachedMembers ?? [])
      || JSON.stringify(before?.cachedMembers ?? null) === JSON.stringify(after?.cachedMembers ?? null);
    if (sameOrigin && sameCache) return null;
  }
  return { objects: nextObjects, settings: nextSettings };
}

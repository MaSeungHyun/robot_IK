import { RACK_M_MODEL } from "@/constants/cycle";
import { RACK_CONFIG } from "@/constants/rack";
import type { ArrayAxis } from "@/domain/layout/arrayPlacement";
import { incrementLineLabel, isLineSignEnabled } from "@/domain/layout/lineLabel";
import { asrsFootprint } from "@/domain/rack/asrsLayout";
import type { EquipmentPose, EquipmentSettings, RackArrayGroup, SceneEquipment } from "@/types/layout";

export type ArrayGroupParams = { count: number; gap: number; axis: ArrayAxis; incrementLabel: boolean };

const DEFAULTS: ArrayGroupParams = { count: 1, gap: 0.5, axis: "z", incrementLabel: false };

export function clampArrayCount(value: number) {
  return Math.min(50, Math.max(1, Math.floor(value)));
}

export function clampArrayGap(value: number) {
  return Math.max(0, Number.isFinite(value) ? value : DEFAULTS.gap);
}

export function arrayGroupParams(settings: EquipmentSettings | undefined): ArrayGroupParams {
  const group = settings?.arrayGroup;
  return {
    count: clampArrayCount(group?.count ?? DEFAULTS.count),
    gap: clampArrayGap(group?.gap ?? DEFAULTS.gap),
    axis: group?.axis === "x" ? "x" : "z",
    incrementLabel: group?.incrementLabel === true,
  };
}

export function rackArrayFootprint(object: Pick<SceneEquipment, "kind">, settings: EquipmentSettings | undefined): [number, number] {
  if (object.kind !== "rack") return [1, 1];
  if (settings?.rackType === "mobile") return [RACK_M_MODEL.width, RACK_M_MODEL.depth];
  if (settings?.rackType === "asrs") return asrsFootprint(settings);
  return RACK_CONFIG.footprint;
}

export function arraySlotPose(origin: EquipmentPose, footprint: readonly [number, number], axis: ArrayAxis, gap: number, index: number): EquipmentPose {
  if (index <= 0) return { x: origin.x, z: origin.z, yaw: origin.yaw };
  const step = (axis === "x" ? footprint[0] : footprint[1]) + Math.max(0, gap);
  const dx = axis === "x" ? Math.cos(origin.yaw) : Math.sin(origin.yaw);
  const dz = axis === "x" ? -Math.sin(origin.yaw) : Math.cos(origin.yaw);
  return { x: origin.x + dx * step * index, z: origin.z + dz * step * index, yaw: origin.yaw };
}

export function originFromSlot(pose: EquipmentPose, footprint: readonly [number, number], axis: ArrayAxis, gap: number, index: number): EquipmentPose {
  if (index <= 0) return { x: pose.x, z: pose.z, yaw: pose.yaw };
  const step = (axis === "x" ? footprint[0] : footprint[1]) + Math.max(0, gap);
  const dx = axis === "x" ? Math.cos(pose.yaw) : Math.sin(pose.yaw);
  const dz = axis === "x" ? -Math.sin(pose.yaw) : Math.cos(pose.yaw);
  return { x: pose.x - dx * step * index, z: pose.z - dz * step * index, yaw: pose.yaw };
}

export function arrayGroupMembers(objects: readonly SceneEquipment[], settings: Record<string, EquipmentSettings | undefined>, groupId: string) {
  return objects
    .map((object) => ({ object, group: settings[object.id]?.arrayGroup }))
    .filter((entry): entry is { object: SceneEquipment; group: RackArrayGroup } => entry.group?.id === groupId)
    .sort((a, b) => a.group.index - b.group.index);
}

export function isArrayGroupSelected(state: { objects: SceneEquipment[]; settings: Record<string, EquipmentSettings | undefined>; selected: string | null; selection: string[] }, selectedIds: (state: { objects: SceneEquipment[]; selected: string | null; selection: string[] }) => string[]) {
  if (!state.selected) return false;
  const groupId = state.settings[state.selected]?.arrayGroup?.id;
  if (!groupId) return false;
  const members = arrayGroupMembers(state.objects, state.settings, groupId);
  if (members.length < 2) return false;
  const ids = selectedIds(state);
  return members.every((entry) => ids.includes(entry.object.id)) && ids.length === members.length;
}

export type ArrayGroupPlan = {
  removeIds: string[];
  keep: { id: string; index: number; pose: EquipmentPose }[];
  create: { index: number; pose: EquipmentPose }[];
  leaderId: string;
  meta: Omit<RackArrayGroup, "index">;
  ungroup: boolean;
};

function skippedSlots(raw: number[] | undefined, count: number) {
  return [...new Set((raw ?? []).filter((index) => Number.isInteger(index) && index >= 0 && index < count))].sort((a, b) => a - b);
}

function desiredIndices(count: number, skipped: number[]) {
  const skip = new Set(skipped);
  return Array.from({ length: count }, (_, index) => index).filter((index) => !skip.has(index));
}

/** count/gap/axis/increment 변경 시 멤버를 늘리거나 줄이고 슬롯에 재배치하는 계획. count 1 이면 그룹 해제 + 나머지 삭제. */
export function planRackArray(
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings | undefined>,
  sourceId: string,
  patch: Partial<ArrayGroupParams>,
): ArrayGroupPlan | null {
  const source = objects.find((object) => object.id === sourceId);
  if (!source || source.kind !== "rack") return null;
  const current = settings[sourceId]?.arrayGroup;
  const members = current ? arrayGroupMembers(objects, settings, current.id) : [];
  const leader = members[0]?.object ?? source;
  const leaderSettings = settings[leader.id] ?? settings[sourceId];
  const params: ArrayGroupParams = {
    ...arrayGroupParams(current ? settings[sourceId] : undefined),
    ...patch,
  };
  params.count = clampArrayCount(params.count);
  params.gap = clampArrayGap(params.gap);
  const footprint = rackArrayFootprint(source, leaderSettings);
  if (params.count < 2) {
    const removeIds = members.filter((entry) => entry.object.id !== sourceId).map((entry) => entry.object.id);
    if (!current && !removeIds.length) return null;
    return {
      removeIds,
      keep: [{ id: sourceId, index: 0, pose: { x: source.x, z: source.z, yaw: source.yaw } }],
      create: [],
      leaderId: sourceId,
      meta: { id: current?.id ?? "", count: 1, gap: params.gap, axis: params.axis, incrementLabel: params.incrementLabel, skipped: [], origin: { x: source.x, z: source.z, yaw: source.yaw } },
      ungroup: true,
    };
  }
  const origin = current?.origin ?? { x: source.x, z: source.z, yaw: source.yaw };
  const skipped = skippedSlots(current?.skipped, params.count);
  const indices = desiredIndices(params.count, skipped);
  const byIndex = new Map(members.map((entry) => [entry.group.index, entry.object]));
  if (!current && !byIndex.has(0)) byIndex.set(0, source);
  const keep: ArrayGroupPlan["keep"] = [];
  const create: ArrayGroupPlan["create"] = [];
  for (const index of indices) {
    const pose = arraySlotPose(origin, footprint, params.axis, params.gap, index);
    const existing = byIndex.get(index);
    if (existing) keep.push({ id: existing.id, index, pose });
    else create.push({ index, pose });
  }
  const keepIds = new Set(keep.map((entry) => entry.id));
  const removeIds = members.map((entry) => entry.object.id).filter((id) => !keepIds.has(id));
  const meta: Omit<RackArrayGroup, "index"> = {
    id: current?.id ?? "ag-" + source.id,
    count: params.count,
    gap: params.gap,
    axis: params.axis,
    incrementLabel: params.incrementLabel,
    skipped,
    origin,
  };
  return { removeIds, keep, create, leaderId: leader.id, meta, ungroup: false };
}

export function memberSettings(leader: EquipmentSettings, meta: Omit<RackArrayGroup, "index">, index: number, isNew = false): Partial<EquipmentSettings> {
  const patch: Partial<EquipmentSettings> = {
    showLineSign: isLineSignEnabled(leader),
    arrayGroup: { ...meta, index, skipped: meta.skipped ? [...meta.skipped] : [], origin: meta.origin ? { ...meta.origin } : undefined },
  };
  if (meta.incrementLabel) patch.lineLabel = incrementLineLabel(leader.lineLabel, index + 1);
  else if (isNew) patch.lineLabel = leader.lineLabel ?? "";
  return patch;
}

export function clearArrayGroup(config: EquipmentSettings): EquipmentSettings {
  if (!config.arrayGroup) return config;
  const next = { ...config };
  delete next.arrayGroup;
  return next;
}

/** 개별 삭제 후 남은 멤버의 skipped 를 갱신하고, 1개만 남으면 그룹을 해제한다. */
export function afterArrayMembersRemoved(
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings>,
  removed: { id: string; group: RackArrayGroup }[],
) {
  const next = { ...settings };
  let changed = false;
  const byGroup = new Map<string, number[]>();
  for (const entry of removed) {
    const list = byGroup.get(entry.group.id) ?? [];
    list.push(entry.group.index);
    byGroup.set(entry.group.id, list);
  }
  for (const [groupId, indices] of byGroup) {
    const members = arrayGroupMembers(objects, next, groupId);
    if (members.length <= 1) {
      for (const entry of members) {
        next[entry.object.id] = clearArrayGroup(next[entry.object.id]);
        changed = true;
      }
      continue;
    }
    const sample = members[0].group;
    const skipped = skippedSlots([...(sample.skipped ?? []), ...indices], sample.count);
    const meta: Omit<RackArrayGroup, "index"> = { ...sample, skipped, origin: sample.origin ? { ...sample.origin } : undefined };
    delete (meta as { index?: number }).index;
    for (const entry of members) {
      next[entry.object.id] = { ...next[entry.object.id], arrayGroup: { ...meta, index: entry.group.index } };
      changed = true;
    }
  }
  return changed ? next : settings;
}

/** 그룹 전체 이동 후에는 원점을 다시 구하고, index 0 만 개별 이동한 경우에도 원점을 맞춘다. */
export function syncArrayOrigins(
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings>,
  movedIds: readonly string[],
) {
  const next = { ...settings };
  let changed = false;
  const groups = new Set<string>();
  for (const id of movedIds) {
    const groupId = settings[id]?.arrayGroup?.id;
    if (groupId) groups.add(groupId);
  }
  for (const groupId of groups) {
    const members = arrayGroupMembers(objects, next, groupId);
    if (!members.length) continue;
    const sample = members[0].group;
    const moved = new Set(movedIds);
    const allMoved = members.every((entry) => moved.has(entry.object.id));
    const source = members.find((entry) => entry.group.index === 0);
    let origin = sample.origin ?? { x: members[0].object.x, z: members[0].object.z, yaw: members[0].object.yaw };
    if (allMoved || (source && moved.has(source.object.id))) {
      const anchor = allMoved ? members[0] : source!;
      const footprint = rackArrayFootprint(anchor.object, next[anchor.object.id]);
      origin = originFromSlot(anchor.object, footprint, sample.axis, sample.gap, anchor.group.index);
    } else continue;
    if (sample.origin && Math.abs(sample.origin.x - origin.x) < 1e-8 && Math.abs(sample.origin.z - origin.z) < 1e-8 && Math.abs(sample.origin.yaw - origin.yaw) < 1e-8) continue;
    const meta: Omit<RackArrayGroup, "index"> = { ...sample, origin, skipped: sample.skipped ? [...sample.skipped] : [] };
    delete (meta as { index?: number }).index;
    for (const entry of members) next[entry.object.id] = { ...next[entry.object.id], arrayGroup: { ...meta, index: entry.group.index } };
    changed = true;
  }
  return changed ? next : settings;
}

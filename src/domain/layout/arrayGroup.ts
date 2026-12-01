import { ASRS_DEFAULTS } from "@/constants/asrsRack";
import { RACK_M_MODEL } from "@/constants/cycle";
import { AMR_MODEL, PALLET_MODEL, RACK_MODEL, SCAN_TUNNEL_MODEL } from "@/constants/modelPoints.generated";
import { CRANE_DEFAULTS } from "@/constants/crane";
import { CONVEYOR_LAYOUT } from "@/constants/conveyorLayoutConfig";
import { MODEL_FOOTPRINT } from "@/constants/footprints";
import { RACK_CONFIG } from "@/constants/rack";
import { SCAN_TUNNEL } from "@/domain/conveyor/scanTunnel";
import { incrementLineLabel, isLineSignEnabled } from "@/domain/layout/lineLabel";
import { asrsFootprint, asrsFrame, asrsGridSlots, asrsParams } from "@/domain/rack/asrsLayout";
import type {
  ArrayGroupRef,
  ArrayModifier,
  ArrayOffsetVec,
  EquipmentKind,
  EquipmentModifier,
  EquipmentPose,
  EquipmentSettings,
  RackArrayGroup,
  SceneEquipment,
} from "@/types/layout";

export type ArraySlotPose = EquipmentPose & { y?: number };
export type ArrayGroupPatch = Partial<Omit<ArrayGroupParams, "relative" | "constant">> & {
  enabled?: boolean;
  relative?: Partial<ArrayOffsetVec>;
  constant?: Partial<ArrayOffsetVec>;
  /** 빈 슬롯 인덱스. 지정하면 기존 skipped 를 덮어쓴다. */
  skipped?: number[];
};
export type ArrayGroupParams = {
  count: number;
  incrementLabel: boolean;
  relativeOffset: boolean;
  relative: ArrayOffsetVec;
  constantOffset: boolean;
  constant: ArrayOffsetVec;
};

export const ARRAY_MEMBER_SEP = "~";

const ZERO: ArrayOffsetVec = { x: 0, y: 0, z: 0 };
const DEFAULTS: ArrayGroupParams = {
  count: 1,
  incrementLabel: true,
  relativeOffset: true,
  relative: { x: 0, y: 0, z: 1 },
  constantOffset: false,
  constant: { x: 0, y: 0, z: 0 },
};

const STRIP_FROM_COPIES: (keyof EquipmentSettings)[] = [
  "agvPath",
  "stopPoints",
  "forkliftBackupFor",
  "shuttleZones",
  "mountedOn",
  "modifiers",
];

const almost = (a: number, b: number) => Math.abs(a - b) < 1e-8;

export function arrayMemberId(originId: string, index: number) {
  return originId + ARRAY_MEMBER_SEP + String(index);
}

export function isLegacyArrayGroup(value: ArrayGroupRef | RackArrayGroup | undefined): value is RackArrayGroup {
  return !!value && typeof (value as RackArrayGroup).count === "number";
}

export function isArrayGroupRef(value: ArrayGroupRef | RackArrayGroup | undefined): value is ArrayGroupRef {
  return !!value && typeof value.id === "string" && typeof value.index === "number" && !isLegacyArrayGroup(value);
}

export function clampArrayCount(value: number) {
  return Math.min(50, Math.max(1, Math.floor(value)));
}

function clampFactor(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(20, Math.max(-20, value));
}

function clampMeters(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(50, Math.max(-50, value));
}

function vec3(value: ArrayOffsetVec | undefined, fallback: ArrayOffsetVec, clamp: (n: number) => number): ArrayOffsetVec {
  return {
    x: clamp(value?.x ?? fallback.x),
    y: clamp(value?.y ?? fallback.y),
    z: clamp(value?.z ?? fallback.z),
  };
}

function sameVec(a: ArrayOffsetVec, b: ArrayOffsetVec) {
  return almost(a.x, b.x) && almost(a.y, b.y) && almost(a.z, b.z);
}

function boundsSize(min: readonly [number, number, number], max: readonly [number, number, number]): ArrayOffsetVec {
  return {
    x: Math.max(0.01, max[0] - min[0]),
    y: Math.max(0.01, max[1] - min[1]),
    z: Math.max(0.01, max[2] - min[2]),
  };
}

function skippedSlots(raw: number[] | undefined, count: number) {
  return [...new Set((raw ?? []).filter((index) => Number.isInteger(index) && index >= 0 && index < count))].sort((a, b) => a - b);
}

function desiredIndices(count: number, skipped: number[]) {
  const skip = new Set(skipped);
  return Array.from({ length: count }, (_, index) => index).filter((index) => !skip.has(index));
}

export function defaultArrayParams(): ArrayGroupParams {
  return { ...DEFAULTS, relative: { ...DEFAULTS.relative }, constant: { ...DEFAULTS.constant } };
}

export function paramsFromModifier(modifier: ArrayModifier): ArrayGroupParams {
  return {
    count: clampArrayCount(modifier.count),
    incrementLabel: modifier.incrementLabel !== false,
    relativeOffset: modifier.relative?.on !== false,
    relative: vec3(modifier.relative, DEFAULTS.relative, clampFactor),
    constantOffset: modifier.constant?.on === true,
    constant: vec3(modifier.constant, ZERO, clampMeters),
  };
}

export function modifierFromParams(id: string, params: ArrayGroupParams, extras: Partial<ArrayModifier> = {}): ArrayModifier {
  const modifier: ArrayModifier = {
    id,
    type: "array",
    enabled: extras.enabled !== false,
    count: params.count,
    relative: { on: params.relativeOffset, ...params.relative },
    constant: { on: params.constantOffset, ...params.constant },
    incrementLabel: params.incrementLabel,
    skipped: extras.skipped ? [...extras.skipped] : [],
    origin: extras.origin ? { ...extras.origin } : undefined,
    overrides: extras.overrides,
  };
  if (extras.cachedMembers?.length) modifier.cachedMembers = extras.cachedMembers;
  if (extras.cachedLinks?.length) modifier.cachedLinks = extras.cachedLinks;
  return modifier;
}

/** 구 저장본(axis+gap)은 그 축에 상대 1 + 상수 gap 으로 옮긴다. modifiers 가 있으면 그 값을 쓴다. */
export function arrayGroupParams(settings: { arrayGroup?: ArrayGroupRef | RackArrayGroup; modifiers?: EquipmentModifier[] } | undefined): ArrayGroupParams {
  const modifier = settings?.modifiers?.find((entry): entry is ArrayModifier => entry.type === "array");
  if (modifier) return paramsFromModifier(modifier);
  const group = settings?.arrayGroup;
  if (!isLegacyArrayGroup(group)) return defaultArrayParams();
  const hasNew = group.relativeOffset !== undefined || group.constantOffset !== undefined || !!group.relative || !!group.constant;
  if (!hasNew && (group.axis || group.gap !== undefined)) {
    const axis = group.axis === "x" ? "x" : "z";
    const gap = Number.isFinite(group.gap) ? (group.gap as number) : 0.5;
    return {
      count: clampArrayCount(group.count),
      incrementLabel: group.incrementLabel !== false,
      relativeOffset: true,
      relative: { x: axis === "x" ? 1 : 0, y: 0, z: axis === "z" ? 1 : 0 },
      constantOffset: gap !== 0,
      constant: { x: axis === "x" ? clampMeters(gap) : 0, y: 0, z: axis === "z" ? clampMeters(gap) : 0 },
    };
  }
  return {
    count: clampArrayCount(group.count),
    incrementLabel: group.incrementLabel !== false,
    relativeOffset: group.relativeOffset !== false,
    relative: vec3(group.relative, DEFAULTS.relative, clampFactor),
    constantOffset: group.constantOffset === true,
    constant: vec3(group.constant, ZERO, clampMeters),
  };
}

export function mergeArrayGroupParams(base: ArrayGroupParams, patch: ArrayGroupPatch): ArrayGroupParams {
  return {
    count: clampArrayCount(patch.count ?? base.count),
    incrementLabel: patch.incrementLabel ?? base.incrementLabel,
    relativeOffset: patch.relativeOffset ?? base.relativeOffset,
    relative: vec3({ ...base.relative, ...patch.relative }, DEFAULTS.relative, clampFactor),
    constantOffset: patch.constantOffset ?? base.constantOffset,
    constant: vec3({ ...base.constant, ...patch.constant }, ZERO, clampMeters),
  };
}

export function groupIdOf(settings: EquipmentSettings | undefined): string | undefined {
  const modifier = settings?.modifiers?.find((entry) => entry.type === "array");
  if (modifier) return modifier.id;
  return settings?.arrayGroup?.id;
}

export function ownerOfModifier(
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings | undefined>,
  modifierId: string,
): { object: SceneEquipment; modifier: ArrayModifier } | undefined {
  for (const object of objects) {
    const modifier = settings[object.id]?.modifiers?.find((entry): entry is ArrayModifier => entry.type === "array" && entry.id === modifierId);
    if (modifier) return { object, modifier };
  }
  return undefined;
}

export function arrayModifierFor(
  id: string,
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings | undefined>,
): ArrayModifier | undefined {
  const self = settings[id];
  const owned = self?.modifiers?.find((entry): entry is ArrayModifier => entry.type === "array");
  if (owned) return owned;
  const ref = self?.arrayGroup;
  if (!ref) return undefined;
  return ownerOfModifier(objects, settings, ref.id)?.modifier;
}

export function arrayGroupParamsFor(
  id: string,
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings | undefined>,
): ArrayGroupParams {
  const modifier = arrayModifierFor(id, objects, settings);
  if (modifier) return paramsFromModifier(modifier);
  return arrayGroupParams(settings[id]);
}

export function canAddArrayModifier(settings: EquipmentSettings | undefined) {
  if (!settings) return false;
  if (settings.modifiers?.some((entry) => entry.type === "array")) return false;
  if (settings.arrayGroup) return false;
  return true;
}

export function hasLineLabelCapability(settings: EquipmentSettings | undefined) {
  return settings?.rackType === "asrs" || settings?.showLineSign === true || !!(settings?.lineLabel && settings.lineLabel.length);
}

export function rackArrayFootprint(object: Pick<SceneEquipment, "kind">, settings: EquipmentSettings | undefined): [number, number] {
  const size = arrayItemSize(object as SceneEquipment, settings);
  return [size.x, size.z];
}

/** 로컬 바운딩 크기 (m): X=폭, Y=높이, Z=길이. 상대 오프셋의 단위. */
export function rackArraySize(object: Pick<SceneEquipment, "kind">, settings: EquipmentSettings | undefined): ArrayOffsetVec {
  return arrayItemSize(object as SceneEquipment, settings);
}

export function arrayItemSize(object: Pick<SceneEquipment, "kind" | "conveyorLength" | "floor">, settings: EquipmentSettings | undefined): ArrayOffsetVec {
  if (object.kind === "rack") {
    const [x, z] = settings?.rackType === "mobile"
      ? [RACK_M_MODEL.width, RACK_M_MODEL.depth]
      : settings?.rackType === "asrs"
        ? asrsFootprint(settings)
        : RACK_CONFIG.footprint;
    let y = Math.max(0.01, RACK_MODEL.max[1]);
    if (settings?.rackType === "mobile") y = Math.max(0.01, RACK_M_MODEL.height);
    if (settings?.rackType === "asrs") {
      const frame = asrsFrame(asrsGridSlots(asrsParams(settings)));
      y = Math.max(0.01, frame.height + ASRS_DEFAULTS.lidThickness);
    }
    return { x: Math.max(0.01, x), y, z: Math.max(0.01, z) };
  }
  if (object.kind === "conveyor") {
    const length = object.conveyorLength ?? CONVEYOR_LAYOUT.length;
    return { x: Math.max(0.01, CONVEYOR_LAYOUT.width), y: Math.max(0.01, CONVEYOR_LAYOUT.height), z: Math.max(0.01, length) };
  }
  if (object.kind === "scanner") {
    return {
      x: Math.max(0.01, SCAN_TUNNEL.width),
      y: Math.max(0.01, SCAN_TUNNEL_MODEL.max[1] - SCAN_TUNNEL_MODEL.min[1]),
      z: Math.max(0.01, SCAN_TUNNEL.length),
    };
  }
  if (object.kind === "amr") return boundsSize(AMR_MODEL.min, AMR_MODEL.max);
  if (object.kind === "pallet") return boundsSize(PALLET_MODEL.min, PALLET_MODEL.max);
  if (object.kind === "robot") {
    const [x, z] = MODEL_FOOTPRINT.robot;
    return { x: Math.max(0.01, x), y: 1, z: Math.max(0.01, z) };
  }
  if (object.kind === "crane") {
    return {
      x: 2,
      y: Math.max(0.01, settings?.craneMastHeight ?? CRANE_DEFAULTS.mastHeight),
      z: Math.max(0.01, settings?.craneRailLength ?? CRANE_DEFAULTS.railLength),
    };
  }
  if (object.kind === "floor" && object.floor) {
    return { x: Math.max(0.01, object.floor.width), y: Math.max(0.01, object.floor.wallHeight || 1), z: Math.max(0.01, object.floor.depth) };
  }
  if (object.kind === "door") {
    return { x: Math.max(0.01, settings?.doorWidth ?? 2), y: Math.max(0.01, settings?.doorHeight ?? 3), z: 0.2 };
  }
  if (object.kind === "dock") {
    const [x, z] = MODEL_FOOTPRINT.amr;
    return { x: Math.max(0.01, x), y: Math.max(0.01, AMR_MODEL.max[1] - AMR_MODEL.min[1]), z: Math.max(0.01, z) };
  }
  const fallback = MODEL_FOOTPRINT.amr;
  return { x: Math.max(0.01, fallback[0]), y: 1, z: Math.max(0.01, fallback[1]) };
}

/** 한 슬롯 간격(월드 XZ + 높이 Y). 상대 오프셋(바운딩 배수)과 상수 오프셋(m)을 로컬에서 더한 뒤 yaw 로 돌린다. */
export function arrayStep(yaw: number, size: ArrayOffsetVec, params: ArrayGroupParams): ArrayOffsetVec {
  const localX = (params.relativeOffset ? params.relative.x * size.x : 0) + (params.constantOffset ? params.constant.x : 0);
  const localY = (params.relativeOffset ? params.relative.y * size.y : 0) + (params.constantOffset ? params.constant.y : 0);
  const localZ = (params.relativeOffset ? params.relative.z * size.z : 0) + (params.constantOffset ? params.constant.z : 0);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: localX * c + localZ * s, y: localY, z: -localX * s + localZ * c };
}

export function arraySlotPose(origin: ArraySlotPose, size: ArrayOffsetVec, params: ArrayGroupParams, index: number): ArraySlotPose {
  const originY = origin.y ?? 0;
  if (index <= 0) return { x: origin.x, z: origin.z, yaw: origin.yaw, y: originY };
  const step = arrayStep(origin.yaw, size, params);
  return { x: origin.x + step.x * index, z: origin.z + step.z * index, yaw: origin.yaw, y: originY + step.y * index };
}

export function originFromSlot(pose: ArraySlotPose, size: ArrayOffsetVec, params: ArrayGroupParams, index: number): ArraySlotPose {
  const poseY = pose.y ?? 0;
  if (index <= 0) return { x: pose.x, z: pose.z, yaw: pose.yaw, y: poseY };
  const step = arrayStep(pose.yaw, size, params);
  return { x: pose.x - step.x * index, z: pose.z - step.z * index, yaw: pose.yaw, y: poseY - step.y * index };
}

export function arrayGroupMembers(objects: readonly SceneEquipment[], settings: Record<string, EquipmentSettings | undefined>, groupId: string) {
  const owner = ownerOfModifier(objects, settings, groupId);
  const listed = objects
    .map((object) => ({ object, group: settings[object.id]?.arrayGroup }))
    .filter((entry): entry is { object: SceneEquipment; group: ArrayGroupRef | RackArrayGroup } => entry.group?.id === groupId);
  const byId = new Map(listed.map((entry) => [entry.object.id, entry]));
  if (owner && !byId.has(owner.object.id)) {
    listed.push({ object: owner.object, group: { id: groupId, index: 0 } });
  }
  return listed.sort((a, b) => a.group.index - b.group.index);
}

export function isArrayGroupSelected(state: { objects: SceneEquipment[]; settings: Record<string, EquipmentSettings | undefined>; selected: string | null; selection: string[] }, selectedIds: (state: { objects: SceneEquipment[]; selected: string | null; selection: string[] }) => string[]) {
  if (!state.selected) return false;
  const groupId = groupIdOf(state.settings[state.selected]);
  if (!groupId) return false;
  const members = arrayGroupMembers(state.objects, state.settings, groupId);
  if (members.length < 2) return false;
  const ids = selectedIds(state);
  return members.every((entry) => ids.includes(entry.object.id)) && ids.length === members.length;
}

export type ArrayMemberSnapshot = {
  object: SceneEquipment;
  settings: EquipmentSettings;
  riders?: { object: SceneEquipment; settings: EquipmentSettings }[];
};

export type ArrayGroupPlan = {
  removeIds: string[];
  keep: { id: string; index: number; pose: ArraySlotPose }[];
  create: { index: number; pose: ArraySlotPose; snapshot?: ArrayMemberSnapshot }[];
  leaderId: string;
  meta: ArrayModifier;
  ungroup: boolean;
  keepModifier?: boolean;
  restoreLinks?: NonNullable<ArrayModifier["cachedLinks"]>;
};

export function isArrayApplyUnchanged(plan: ArrayGroupPlan, objects: readonly SceneEquipment[], settings: Record<string, EquipmentSettings | undefined>) {
  if (plan.ungroup || plan.create.length || plan.removeIds.length) return false;
  const owner = ownerOfModifier(objects, settings, plan.meta.id);
  if (!owner || owner.object.id !== plan.leaderId) return false;
  const current = paramsFromModifier(owner.modifier);
  const next = paramsFromModifier(plan.meta);
  if (current.count !== next.count || current.incrementLabel !== next.incrementLabel) return false;
  if (current.relativeOffset !== next.relativeOffset || current.constantOffset !== next.constantOffset) return false;
  if (!sameVec(current.relative, next.relative) || !sameVec(current.constant, next.constant)) return false;
  if ((owner.modifier.enabled !== false) !== (plan.meta.enabled !== false)) return false;
  return plan.keep.every((item) => {
    const object = objects.find((entry) => entry.id === item.id);
    if (!object) return false;
    return almost(object.x, item.pose.x) && almost(object.z, item.pose.z) && almost(object.yaw, item.pose.yaw) && almost(object.elevation ?? 0, item.pose.y ?? 0);
  });
}

/** 배열 슬롯 포즈를 장비에 반영한다. Y 오프셋은 elevation 으로 둔다. */
export function applyArrayPose(object: SceneEquipment, pose: ArraySlotPose): SceneEquipment {
  const next: SceneEquipment = { ...object, x: pose.x, z: pose.z, yaw: pose.yaw };
  if (pose.y && Math.abs(pose.y) > 1e-8) next.elevation = pose.y;
  else delete next.elevation;
  return next;
}

/** count/오프셋 변경 시 멤버를 늘리거나 줄이고 슬롯에 재배치한다. count 1 이면 그룹 해제 + 나머지 삭제. 비활성(enabled=false) 은 복사본을 캐시한 뒤 쉽기고, 다시 켜면 같은 설정으로 복구한다. */
export function planArray(
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings | undefined>,
  sourceId: string,
  patch: ArrayGroupPatch,
): ArrayGroupPlan | null {
  const source = objects.find((object) => object.id === sourceId);
  if (!source) return null;
  const attached = arrayModifierFor(sourceId, objects, settings);
  const origin = attached
    ? (ownerOfModifier(objects, settings, attached.id)?.object ?? source)
    : source;
  const members = attached ? arrayGroupMembers(objects, settings, attached.id) : [];
  const leader = origin;
  const leaderSettings = settings[leader.id] ?? settings[sourceId];
  const params = mergeArrayGroupParams(arrayGroupParamsFor(origin.id, objects, settings), patch);
  const legacyGroup = settings[origin.id]?.arrayGroup;
  const originPoseStored = attached?.origin ?? (isLegacyArrayGroup(legacyGroup) ? legacyGroup.origin : undefined);
  const originPose: ArraySlotPose = originPoseStored
    ? { x: originPoseStored.x, z: originPoseStored.z, yaw: originPoseStored.yaw, y: originPoseStored.y ?? 0 }
    : { x: origin.x, z: origin.z, yaw: origin.yaw, y: origin.elevation ?? 0 };
  const sourcePose: ArraySlotPose = origin.id === source.id
    ? { x: source.x, z: source.z, yaw: source.yaw, y: source.elevation ?? 0 }
    : originPose;
  const modifierId = attached?.id ?? "mod-array-" + origin.id;
  const enabled = patch.enabled ?? attached?.enabled !== false;
  const effectiveCount = enabled ? params.count : 1;
  if (effectiveCount < 2) {
    const removeIds = members.filter((entry) => entry.object.id !== origin.id).map((entry) => entry.object.id);
    if (!attached && !removeIds.length && params.count < 2) return null;
    const disabling = !enabled;
    // Drop the modifier only when count is explicitly set to 1 (remove / count field),
    // not when editing offsets or toggling enabled while count is still 1.
    const removing = enabled && patch.count !== undefined && params.count < 2;
    const preservedSkipped = disabling
      ? skippedSlots(attached?.skipped ?? (isLegacyArrayGroup(legacyGroup) ? legacyGroup.skipped : undefined), params.count)
      : [];
    return {
      removeIds,
      keep: [{ id: origin.id, index: 0, pose: sourcePose }],
      create: [],
      leaderId: origin.id,
      meta: modifierFromParams(modifierId, params, {
        enabled,
        skipped: preservedSkipped,
        origin: disabling ? originPose : sourcePose,
        overrides: disabling ? attached?.overrides : undefined,
        cachedMembers: disabling ? attached?.cachedMembers : undefined,
        cachedLinks: disabling ? attached?.cachedLinks : undefined,
      }),
      ungroup: removing,
      keepModifier: !removing,
    };
  }
  const skipped = skippedSlots(
    patch.skipped ?? attached?.skipped ?? (isLegacyArrayGroup(legacyGroup) ? legacyGroup.skipped : undefined),
    params.count,
  );
  const indices = desiredIndices(params.count, skipped);
  const byIndex = new Map(members.map((entry) => [entry.group.index, entry.object]));
  if (!byIndex.has(0)) byIndex.set(0, origin);
  const keep: ArrayGroupPlan["keep"] = [];
  const create: ArrayGroupPlan["create"] = [];
  const size = arrayItemSize(origin, leaderSettings);
  const cacheByIndex = new Map((attached?.cachedMembers ?? []).map((entry) => [entry.index, entry]));
  for (const index of indices) {
    const pose = arraySlotPose(originPose, size, params, index);
    const existing = byIndex.get(index);
    if (existing) keep.push({ id: existing.id, index, pose });
    else {
      const cached = cacheByIndex.get(index);
      create.push({
        index,
        pose,
        snapshot: cached
          ? { object: cached.object, settings: cached.settings, riders: cached.riders }
          : undefined,
      });
    }
  }
  const keepIds = new Set(keep.map((entry) => entry.id));
  const removeIds = members.map((entry) => entry.object.id).filter((id) => !keepIds.has(id) && id !== origin.id);
  return {
    removeIds,
    keep,
    create,
    leaderId: origin.id,
    restoreLinks: attached?.cachedLinks,
    meta: modifierFromParams(modifierId, params, { enabled: true, skipped, origin: originPose, overrides: attached?.overrides }),
    ungroup: false,
  };
}

/** enabled=false 로 쉽길 복사본(실린 팔레트 포함) 과 그 링크를 모디파이어에 스냅샷한다. */
export function snapshotArrayCopies(
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings | undefined>,
  links: ReadonlyArray<NonNullable<ArrayModifier["cachedLinks"]>[number]>,
  members: readonly { object: SceneEquipment; group: { index: number } }[],
  originId: string,
): { cachedMembers: NonNullable<ArrayModifier["cachedMembers"]>; cachedLinks: NonNullable<ArrayModifier["cachedLinks"]> } {
  const clone = <T,>(value: T): T => structuredClone(value);
  const cachedMembers = members
    .filter((entry) => entry.object.id !== originId)
    .map((entry) => {
      const riders = objects
        .filter((object) => object.id !== entry.object.id && settings[object.id]?.mountedOn === entry.object.id)
        .map((object) => ({ object: clone(object), settings: clone(settings[object.id]!) }));
      return {
        index: entry.group.index,
        object: clone(entry.object),
        settings: clone(settings[entry.object.id]!),
        riders: riders.length ? riders : undefined,
      };
    });
  const cachedIds = new Set<string>();
  for (const entry of cachedMembers) {
    cachedIds.add(entry.object.id);
    for (const rider of entry.riders ?? []) cachedIds.add(rider.object.id);
  }
  const cachedLinks = (links ?? []).filter((link) => cachedIds.has(link.from) || cachedIds.has(link.to)).map((link) => clone(link));
  return { cachedMembers, cachedLinks };
}

export function planRackArray(
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings | undefined>,
  sourceId: string,
  patch: ArrayGroupPatch,
) {
  return planArray(objects, settings, sourceId, patch);
}

function originLineLabel(leader: EquipmentSettings, index = 0) {
  const raw = leader.lineLabel?.trim() || "A";
  return incrementLineLabel(raw, 1 - index);
}

/** 그룹이면 원점 라벨에서 슬롯 인덱스만큼 증가한 값을 보여 준다 (빈 슬롯 인덱스는 건너뛰지 않고 유지). */
export function displayArrayLineLabel(id: string, objects: readonly SceneEquipment[], settings: Record<string, EquipmentSettings | undefined>): string {
  const config = settings[id];
  const modifier = arrayModifierFor(id, objects, settings);
  const group = config?.arrayGroup;
  const index = group?.index ?? 0;
  if (!modifier || modifier.incrementLabel === false) return (config?.lineLabel?.trim() || (isLineSignEnabled(config) ? "A" : ""));
  const members = arrayGroupMembers(objects, settings, modifier.id);
  const source = members.find((entry) => entry.group.index === 0) ?? members[0];
  const raw = ((source ? settings[source.object.id]?.lineLabel : config?.lineLabel)?.trim() || "A");
  const origin = source ? incrementLineLabel(raw, 1 - source.group.index) : raw;
  return incrementLineLabel(origin, index + 1);
}

/** 라인 라벨/라인 표시가 바뀐 뒤, 같은 그룹 멤버의 라벨을 원점 기준으로 다시 매긴다. */
export function syncArrayLineLabels(objects: readonly SceneEquipment[], settings: Record<string, EquipmentSettings>, touchedIds: readonly string[]) {
  const groups = new Set<string>();
  for (const id of touchedIds) {
    const groupId = groupIdOf(settings[id]);
    if (groupId) groups.add(groupId);
  }
  if (!groups.size) return settings;
  const next = { ...settings };
  let changed = false;
  for (const groupId of groups) {
    const members = arrayGroupMembers(objects, next, groupId);
    if (members.length < 2) continue;
    const modifier = arrayModifierFor(members[0].object.id, objects, next);
    const increment = modifier ? modifier.incrementLabel !== false : isLegacyArrayGroup(members[0].group) ? members[0].group.incrementLabel !== false : true;
    const touched = members.filter((entry) => touchedIds.includes(entry.object.id));
    const sign = touched.some((entry) => isLineSignEnabled(next[entry.object.id]));
    let originLabel = "A";
    if (increment) {
      const labels = touched.map((entry) => (next[entry.object.id]?.lineLabel ?? "").trim());
      const same = labels.length > 0 && labels.every((label) => label === labels[0]);
      if (touched.length === 1) {
        const entry = touched[0];
        originLabel = incrementLineLabel((next[entry.object.id]?.lineLabel ?? "").trim() || "A", 1 - entry.group.index);
      } else if (same) {
        originLabel = labels[0] || "A";
      } else {
        const source = members.find((entry) => entry.group.index === 0) ?? members[0];
        originLabel = incrementLineLabel((next[source.object.id]?.lineLabel ?? "").trim() || "A", 1 - source.group.index);
      }
    } else {
      const source = touched[0] ?? members[0];
      originLabel = (next[source.object.id]?.lineLabel ?? "").trim();
    }
    for (const entry of members) {
      const current = next[entry.object.id];
      if (!current) continue;
      const lineLabel = increment ? incrementLineLabel(originLabel || "A", entry.group.index + 1) : originLabel;
      const showLineSign = sign ? true : current.showLineSign;
      if (current.lineLabel === lineLabel && current.showLineSign === showLineSign) continue;
      next[entry.object.id] = { ...current, lineLabel, ...(sign ? { showLineSign: true } : {}) };
      changed = true;
    }
  }
  return changed ? next : settings;
}

export function memberSettings(leader: EquipmentSettings, modifier: ArrayModifier, index: number, isNew = false): Partial<EquipmentSettings> {
  const patch: Partial<EquipmentSettings> = { showLineSign: isLineSignEnabled(leader), arrayGroup: { id: modifier.id, index } };
  if (modifier.incrementLabel !== false) patch.lineLabel = incrementLineLabel(originLineLabel(leader, 0), index + 1);
  else if (isNew) patch.lineLabel = leader.lineLabel ?? "";
  return patch;
}

export function copyOriginSettings(leader: EquipmentSettings, kind: EquipmentKind): EquipmentSettings {
  const next: EquipmentSettings = { ...leader };
  for (const key of STRIP_FROM_COPIES) delete next[key];
  if (kind === "amr" || kind === "crane") {
    delete next.agvPath;
    delete next.stopPoints;
    delete next.forkliftBackupFor;
  }
  return next;
}

export function clearArrayGroup(config: EquipmentSettings): EquipmentSettings {
  return clearArrayMembership(config);
}

export function clearArrayMembership(config: EquipmentSettings): EquipmentSettings {
  if (!config.arrayGroup && !config.modifiers?.some((entry) => entry.type === "array")) return config;
  const next = { ...config };
  delete next.arrayGroup;
  if (next.modifiers) {
    next.modifiers = next.modifiers.filter((entry) => entry.type !== "array");
    if (!next.modifiers.length) delete next.modifiers;
  }
  return next;
}

export function setOriginModifier(config: EquipmentSettings, modifier: ArrayModifier): EquipmentSettings {
  const others = (config.modifiers ?? []).filter((entry) => entry.id !== modifier.id && entry.type !== "array");
  const next: EquipmentSettings = { ...config, modifiers: [...others, modifier] };
  delete next.arrayGroup;
  return next;
}

/** 원본이 삭제되면 멤버도 함께 지운다. */
export function expandRemovedArrayIds(
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings | undefined>,
  gone: Set<string>,
) {
  const extra: string[] = [];
  for (const id of gone) {
    const mods = settings[id]?.modifiers ?? [];
    for (const modifier of mods) {
      if (modifier.type !== "array") continue;
      for (const entry of arrayGroupMembers(objects, settings, modifier.id)) extra.push(entry.object.id);
    }
  }
  for (const id of extra) gone.add(id);
  return gone;
}

/** 개별 삭제 후 남은 멤버의 skipped 를 갱신하고, 1개만 남으면 그룹을 해제한다. */
export function afterArrayMembersRemoved(
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings>,
  removed: { id: string; group: ArrayGroupRef | RackArrayGroup }[],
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
    const owner = ownerOfModifier(objects, next, groupId);
    if (members.length <= 1 || !owner) {
      for (const entry of members) {
        next[entry.object.id] = clearArrayMembership(next[entry.object.id]);
        changed = true;
      }
      continue;
    }
    const params = paramsFromModifier(owner.modifier);
    const skipped = skippedSlots([...(owner.modifier.skipped ?? []), ...indices], params.count);
    next[owner.object.id] = setOriginModifier(next[owner.object.id], { ...owner.modifier, skipped });
    for (const entry of members) {
      if (entry.object.id === owner.object.id) continue;
      next[entry.object.id] = { ...next[entry.object.id], arrayGroup: { id: groupId, index: entry.group.index } };
    }
    changed = true;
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
    const groupId = groupIdOf(settings[id]);
    if (groupId) groups.add(groupId);
  }
  for (const groupId of groups) {
    const members = arrayGroupMembers(objects, next, groupId);
    if (!members.length) continue;
    const owner = ownerOfModifier(objects, next, groupId);
    if (!owner) continue;
    const moved = new Set(movedIds);
    const allMoved = members.every((entry) => moved.has(entry.object.id));
    const source = members.find((entry) => entry.group.index === 0);
    const params = paramsFromModifier(owner.modifier);
    let origin: ArraySlotPose = owner.modifier.origin
      ? { x: owner.modifier.origin.x, z: owner.modifier.origin.z, yaw: owner.modifier.origin.yaw, y: owner.modifier.origin.y ?? 0 }
      : { x: members[0].object.x, z: members[0].object.z, yaw: members[0].object.yaw, y: members[0].object.elevation ?? 0 };
    if (allMoved || (source && moved.has(source.object.id))) {
      const anchor = allMoved ? members[0] : source!;
      const size = arrayItemSize(anchor.object, next[anchor.object.id]);
      const pose: ArraySlotPose = { x: anchor.object.x, z: anchor.object.z, yaw: anchor.object.yaw, y: anchor.object.elevation ?? 0 };
      origin = originFromSlot(pose, size, params, anchor.group.index);
    } else continue;
    if (
      owner.modifier.origin &&
      almost(owner.modifier.origin.x, origin.x) &&
      almost(owner.modifier.origin.z, origin.z) &&
      almost(owner.modifier.origin.yaw, origin.yaw) &&
      almost(owner.modifier.origin.y ?? 0, origin.y ?? 0)
    ) continue;
    next[owner.object.id] = setOriginModifier(next[owner.object.id], { ...owner.modifier, origin });
    changed = true;
  }
  return changed ? next : settings;
}

/** 구 settings.arrayGroup(파라미터 복제)을 원본 modifiers + 멤버 참조로 옮기고, 멤버 id 를 originId~index 로 맞춘다. */
export function migrateSceneModifiers(
  objects: readonly SceneEquipment[],
  settings: Record<string, EquipmentSettings>,
): { objects: SceneEquipment[]; settings: Record<string, EquipmentSettings>; idMap: Map<string, string> } {
  const idMap = new Map<string, string>();
  let nextObjects = objects.map((object) => ({ ...object }));
  const next: Record<string, EquipmentSettings> = { ...settings };
  const legacyIds = new Set<string>();
  for (const object of nextObjects) {
    const group = next[object.id]?.arrayGroup;
    if (isLegacyArrayGroup(group)) legacyIds.add(group.id);
  }
  for (const groupId of legacyIds) {
    const members = nextObjects
      .map((object) => ({ object, group: next[object.id]?.arrayGroup }))
      .filter((entry): entry is { object: SceneEquipment; group: RackArrayGroup } => isLegacyArrayGroup(entry.group) && entry.group.id === groupId)
      .sort((a, b) => a.group.index - b.group.index);
    if (!members.length) continue;
    const originEntry = members.find((entry) => entry.group.index === 0) ?? members[0];
    const origin = originEntry.object;
    const params = arrayGroupParams({ arrayGroup: originEntry.group });
    const modifier = modifierFromParams(groupId, params, {
      enabled: true,
      skipped: originEntry.group.skipped ? [...originEntry.group.skipped] : [],
      origin: originEntry.group.origin ? { ...originEntry.group.origin } : { x: origin.x, z: origin.z, yaw: origin.yaw, y: origin.elevation ?? 0 },
    });
    next[origin.id] = setOriginModifier(next[origin.id], modifier);
    for (const entry of members) {
      if (entry.object.id === origin.id) continue;
      const config = { ...next[entry.object.id] };
      delete config.modifiers;
      config.arrayGroup = { id: groupId, index: entry.group.index };
      const desiredId = arrayMemberId(origin.id, entry.group.index);
      const collision = nextObjects.some((object) => object.id === desiredId);
      if (desiredId !== entry.object.id && !collision) {
        idMap.set(entry.object.id, desiredId);
        nextObjects = nextObjects.map((object) => (object.id === entry.object.id ? { ...object, id: desiredId } : object));
        next[desiredId] = config;
        delete next[entry.object.id];
      } else {
        next[entry.object.id] = config;
      }
    }
  }
  return { objects: nextObjects, settings: next, idMap };
}


import { ASRS_DEFAULTS as D } from "@/constants/asrsRack";
import type { RackSlot } from "@/constants/rack";
import { asrsSlotName } from "@/domain/crane/rigNames";
import type { EquipmentSettings } from "@/types/layout";

/**
 * AS/RS 랙(rackType "asrs") 슬롯 배치. 우선순위: ① 실제 GLB(Rack_AS.glb) 의 슬롯 empty (모델이 로드되면 registerAsrsModelSlots)
 * ② 설정(asrsBays / asrsLevels / asrsDepth)으로 계산한 플레이스홀더 격자.
 * 랙 로컬 프레임: 원점 = 바닥 중심, bay 는 +Z, 단은 +Y, 적재면 = +X. 슬롯 점 = 팔레트 밑면 중심.
 * 슬롯 번호 순서: 단 → bay → 깊이 (낮은 단부터).
 */
export type AsrsParams = { bays: number; levels: number; depth: 1 | 2 };

const clampInt = (value: number | undefined, [min, max]: readonly number[], fallback: number) => {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(max, Math.max(min, n));
};

/** 설정 → 격자 파라미터 (허용 범위로 자른다). */
export function asrsParams(settings: Pick<EquipmentSettings, "asrsBays" | "asrsLevels" | "asrsDepth"> | undefined): AsrsParams {
  return {
    bays: clampInt(settings?.asrsBays, D.limits.bays, D.bays),
    levels: clampInt(settings?.asrsLevels, D.limits.levels, D.levels),
    depth: settings?.asrsDepth === 2 ? 2 : D.depth,
  };
}

/** 플레이스홀더 격자 슬롯 (이름은 모델러 규약과 같다: Rack_B01_L01_point). */
export function asrsGridSlots({ bays, levels, depth }: AsrsParams): RackSlot[] {
  const slots: RackSlot[] = [];
  for (let level = 1; level <= levels; level++)
    for (let bay = 1; bay <= bays; bay++)
      for (let deep = 1; deep <= depth; deep++)
        slots.push({
          name: asrsSlotName(bay, level, deep, depth),
          level,
          column: "C",
          bay,
          deep,
          // 2-deep: 1 = 통로 쪽(+X), 2 = 안쪽(-X).
          x: depth === 1 ? 0 : (deep === 1 ? 1 : -1) * (D.slotDepth / 2),
          y: D.firstLevelY + (level - 1) * D.levelPitch,
          z: (bay - 1 - (bays - 1) / 2) * D.bayPitch,
        });
  return slots;
}

/** 슬롯 목록으로 구한 프레임 치수 (플레이스홀더 모델·내비 풋프린트·적재면 x). */
export function asrsFrame(slots: readonly RackSlot[]) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 0;
  for (const s of slots) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minZ = Math.min(minZ, s.z); maxZ = Math.max(maxZ, s.z);
    maxY = Math.max(maxY, s.y);
  }
  if (!slots.length) return { front: 0, back: 0, minZ: 0, maxZ: 0, height: 0 };
  return {
    front: maxX + D.slotDepth / 2 + D.frameMargin,
    back: minX - D.slotDepth / 2 - D.frameMargin,
    minZ: minZ - D.bayPitch / 2,
    maxZ: maxZ + D.bayPitch / 2,
    height: maxY + D.levelPitch * 0.5,
  };
}

/** 실제 GLB 에서 읽은 슬롯 (모델이 로드되면 등록). 헤드리스에서는 비어 있어 격자를 쓴다. */
let glbSlots: RackSlot[] | null = null;
const gridCache = new Map<string, RackSlot[]>();
export function registerAsrsModelSlots(slots: RackSlot[] | null) {
  glbSlots = slots && slots.length ? slots : null;
  gridCache.clear();
}

/** 시뮬이 쓰는 AS/RS 랙 슬롯: GLB 슬롯이 있으면 그것, 없으면 설정 격자 (같은 설정은 같은 배열을 돌려준다). */
export function asrsSlotsOf(settings: EquipmentSettings | undefined): readonly RackSlot[] {
  if (glbSlots) return glbSlots;
  const params = asrsParams(settings);
  const key = `${params.bays}x${params.levels}x${params.depth}`;
  let slots = gridCache.get(key);
  if (!slots) gridCache.set(key, (slots = asrsGridSlots(params)));
  return slots;
}

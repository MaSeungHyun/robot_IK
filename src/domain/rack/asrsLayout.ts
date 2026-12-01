import { ASRS_DEFAULTS as D } from "@/constants/asrsRack";
import type { RackSlot } from "@/constants/rack";
import { asrsSlotName } from "@/domain/crane/rigNames";
import type { EquipmentSettings } from "@/types/layout";

/**
 * AS/RS 랙(rackType "asrs") 슬롯 배치. 칸 수(asrsBays / asrsLevels / asrsDepth)는 랙마다 설정이 우선한다.
 * 랙 로컬 프레임: 원점 = 바닥 중심, bay 는 +Z, 단은 +Y, 적재면 = +X. 슬롯 점 = 팔레트 밑면 중심.
 * 슬롯 번호 순서: 단 → bay → 깊이 (낮은 단부터).
 */
export type AsrsParams = { bays: number; levels: number; depth: 1 | 2 };
export type AsrsFrame = ReturnType<typeof asrsFrame>;
export type AsrsSettings = Pick<EquipmentSettings, "asrsBays" | "asrsLevels" | "asrsDepth">;

const clampInt = (value: number | undefined, [min, max]: readonly number[], fallback: number) => {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(max, Math.max(min, n));
};

/** 설정 → 격자 파라미터 (허용 범위로 자른다). */
export function asrsParams(settings: AsrsSettings | undefined): AsrsParams {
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
    // 마지막 단도 다른 단과 같은 levelPitch 헤드룸을 갖고, 그 바로 위에 뚜껑이 앉는다.
    // (이전에는 * 0.5 라서 꼭대기만 반 칸처럼 낮아 보였다. 슬롯 y 는 바꾸지 않는다.)
    height: maxY + D.levelPitch,
  };
}

/** 바닥 풋프린트 [로컬 X 폭, 로컬 Z 길이] (배열 복제·간격 계산용, 뚜껑/프리즈와 같은 프레임). */
export function asrsFootprint(settings: AsrsSettings | undefined): [number, number] {
  const frame = asrsFrame(asrsGridSlots(asrsParams(settings)));
  return [frame.front - frame.back, frame.maxZ - frame.minZ];
}

const gridCache = new Map<string, RackSlot[]>();

/** 시뮬이 쓰는 AS/RS 랙 슬롯: 이 랙의 설정 격자 (같은 설정은 같은 배열을 돌려준다). */
export function asrsSlotsOf(settings: EquipmentSettings | undefined): readonly RackSlot[] {
  const params = asrsParams(settings);
  const key = `${params.bays}x${params.levels}x${params.depth}`;
  let slots = gridCache.get(key);
  if (!slots) gridCache.set(key, (slots = asrsGridSlots(params)));
  return slots;
}

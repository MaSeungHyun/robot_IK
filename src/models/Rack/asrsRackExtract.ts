import type { Object3D } from "three";
import type { RackSlot } from "@/constants/rack";
import { parseAsrsSlotName, parseLegacyRackSlotName } from "@/domain/crane/rigNames";
import { RigReport, collectRigNodes } from "@/lib/three/glbRig";

/** bay/단 간격이 이 값(m) 넘게 불규칙하면 SLOT_PITCH 경고. */
const SLOT_PITCH_TOLERANCE = 0.01;
/** 단 높이가 이 범위(m) 밖이면 단위 오류 의심. */
const SLOT_HEIGHT_LIMITS = [0.2, 60] as const;

/**
 * AS/RS 랙 모델(Rack_AS.glb 또는 같은 이름의 노드를 가진 플레이스홀더)의 슬롯 empty 를 읽는다.
 * 새 이름 Rack_B01_L02[_D2]_point 가 있으면 그것만, 없으면 기존 Rack.glb 이름(Rack_2R_point ...)을 열 L/C/R → bay 로 매핑한다.
 * 좌표는 랙 루트 프레임 (팔레트 밑면 중심). 슬롯이 하나도 없으면 slots 가 비어 있고 호출자가 설정 격자로 대체한다.
 */
export function extractAsrsSlots(root: Object3D): { slots: RackSlot[]; report: RigReport } {
  const report = new RigReport();
  const raw: { name: string; x: number; y: number; z: number; bay: number; level: number; deep: number; plain: boolean }[] = [];
  const legacy: { name: string; x: number; y: number; z: number; level: number | null; plain: boolean }[] = [];
  for (const list of collectRigNodes(root).values())
    for (const node of list) {
      const modern = parseAsrsSlotName(node.name);
      if (modern) { raw.push({ name: node.name, ...node.root, ...modern, plain: node.plain }); continue; }
      const old = parseLegacyRackSlotName(node.name);
      if (old) legacy.push({ name: node.name, ...node.root, level: old.level, plain: node.plain });
    }

  let items = raw;
  if (!raw.length && legacy.length) {
    report.add("LEGACY_NAMES", "info", "기존 Rack.glb 슬롯 이름을 AS/RS 슬롯으로 해석합니다");
    // 단 번호가 모두 있으면 그것, 아니면 높이순 (낮은 쪽이 1단). bay = z 순위.
    const numbered = legacy.every((s) => s.level !== null);
    const heights = [...new Set(legacy.map((s) => Math.round(s.y * 100)))].sort((a, b) => a - b);
    const bayZ = [...new Set(legacy.map((s) => Math.round(s.z * 100)))].sort((a, b) => a - b);
    items = legacy.map((s) => ({ ...s, level: numbered ? (s.level as number) : heights.indexOf(Math.round(s.y * 100)) + 1, bay: bayZ.indexOf(Math.round(s.z * 100)) + 1, deep: 1 }));
  }
  if (!items.length) {
    report.add("SLOT_NONE", "error", "슬롯 empty (Rack_B01_L01_point ...) 가 없어 설정 격자를 씁니다");
    return { slots: [], report };
  }

  // 중복 제거 (같은 bay·단·깊이는 첫 번째).
  const seen = new Set<string>();
  const unique = items.filter((s) => {
    const key = `${s.bay}/${s.level}/${s.deep}`;
    if (seen.has(key)) { report.add("SLOT_DUP", "warn", "같은 bay·단·깊이 슬롯이 중복되어 첫 번째를 씁니다", s.name); return false; }
    return true;
  });
  if (unique.some((s) => !s.plain)) report.add("NOT_PLAIN", "warn", "슬롯 empty 에 회전/스케일이 있어 위치만 읽습니다");

  const maxBay = Math.max(...unique.map((s) => s.bay)), maxLevel = Math.max(...unique.map((s) => s.level)), maxDeep = Math.max(...unique.map((s) => s.deep));
  report.found = unique.length;
  report.total = maxBay * maxLevel * maxDeep;
  if (unique.length !== report.total) report.add("SLOT_GAP", "warn", `격자 ${maxBay}bay x ${maxLevel}단 x ${maxDeep}깊이 중 ${report.total - unique.length}칸이 비어 있습니다`);

  // 간격 균일성 · 방향 · 단위.
  const bayZs = new Map<number, number>(), levelYs = new Map<number, number>();
  for (const s of unique) { bayZs.set(s.bay, s.z); levelYs.set(s.level, s.y); }
  const spread = (map: Map<number, number>) => {
    const keys = [...map.keys()].sort((a, b) => a - b), steps = keys.slice(1).map((k, i) => (map.get(k) as number) - (map.get(keys[i]) as number));
    return { steps, uneven: steps.length > 1 && Math.max(...steps) - Math.min(...steps) > SLOT_PITCH_TOLERANCE, reversed: steps.some((d) => d < 0) };
  };
  const bays = spread(bayZs), levels = spread(levelYs);
  if (bays.uneven || levels.uneven) report.add("SLOT_PITCH", "warn", "bay/단 간격이 균일하지 않습니다 (명시한 좌표를 그대로 씁니다)");
  if (bays.reversed) report.add("AXIS_SUSPECT", "warn", "bay 번호가 +Z 방향으로 증가해야 합니다 (규약)");
  const top = Math.max(...unique.map((s) => s.y));
  if (top < SLOT_HEIGHT_LIMITS[0] || top > SLOT_HEIGHT_LIMITS[1]) report.add("UNIT_SUSPECT", "warn", `최고 슬롯 높이 ${top.toFixed(2)} m: mm 로 내보냈거나 스케일 오류일 수 있습니다`);

  const slots: RackSlot[] = unique
    .sort((a, b) => a.level - b.level || a.bay - b.bay || a.deep - b.deep)
    .map((s) => ({ name: s.name, level: s.level, column: "C" as const, bay: s.bay, deep: s.deep, x: s.x, y: s.y, z: s.z }));
  return { slots, report };
}

import { footprint } from "@/domain/amr/navigation/layoutNavigation";
import { getConveyorLengthPreview } from "@/stores/conveyorLengthPreview";
import type { EquipmentSettings, SceneEquipment } from "@/types/layout";

type SettingsMap = Record<string, EquipmentSettings | undefined>;

/** Current footprint: per-kind model size, instance settings, conveyorLength, and drag preview. */
function equipmentFootprint(o: SceneEquipment, settings?: EquipmentSettings): [number, number] {
  const preview = getConveyorLengthPreview();
  const pose = o.kind === "conveyor" && preview?.id === o.id ? { ...o, conveyorLength: preview.length } : o;
  return footprint(o.kind, pose, settings?.conveyorRole, settings);
}

/** Centre during a length-handle drag (the opposite end stays fixed, so x/z move with length). */
function equipmentCenter(o: SceneEquipment): { x: number; z: number } {
  const preview = getConveyorLengthPreview();
  if (o.kind === "conveyor" && preview?.id === o.id && preview.x != null && preview.z != null) {
    return { x: preview.x, z: preview.z };
  }
  return o;
}

/** 배치 가장자리에 남기는 여백(m). */
const MARGIN = 2;

/** Reads a CSS custom property (design tokens) so canvas colors follow the theme. */
export const cssToken = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
  fallback;

/** Per-category minimap colors (flat, no blue) and Korean legend labels, in legend order. */
export type Category =
  | "floor"
  | "door"
  | "robot"
  | "conveyor"
  | "pallet"
  | "dock"
  | "scanner"
  | "rack"
  | "amr"
  | "forklift";
export const CATEGORY: Record<Category, { label: string; color: string }> = {
  floor: { label: "바닥·룸", color: "rgba(255,255,255,0.18)" },
  door: { label: "문", color: "rgba(255,255,255,0.85)" },
  robot: { label: "로봇", color: "#f59e0b" },
  conveyor: { label: "컨베이어", color: "#a8a29e" },
  pallet: { label: "팔레트 스테이션", color: "#84cc16" },
  dock: { label: "도크", color: "#e879f9" },
  scanner: { label: "스캐너", color: "#fde047" },
  rack: { label: "랙", color: "#f87171" },
  amr: { label: "AMR", color: "#2dd4bf" },
  forklift: { label: "지게차", color: "#fb923c" },
};
export const CATEGORY_ORDER = Object.keys(CATEGORY) as Category[];

type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };
export type MinimapView = { scale: number; ox: number; oz: number };
export type MinimapColors = {
  floor: string;
  wall: string;
  equipment: string;
  amr: string;
};

/** 화면 미니맵과 저장용 썸네일이 같은 팔레트를 쓰도록 테마 토큰에서 읽는다. */
export function minimapColors(): MinimapColors & { camera: string } {
  return {
    floor: "rgba(255,255,255,0.05)",
    wall: "rgba(255,255,255,0.18)",
    equipment: "rgba(255,255,255,0.32)",
    amr: cssToken("--color-brand-primary", CATEGORY.amr.color),
    camera: cssToken("--color-text-primary", "#e5e7eb"),
  };
}

export function layoutBounds(objects: SceneEquipment[], settings?: SettingsMap): Bounds {
  const b = {
    minX: Infinity,
    maxX: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  };
  for (const o of objects) {
    const [w, d] =
      o.kind === "floor" && o.floor
        ? [o.floor.width, o.floor.depth]
        : equipmentFootprint(o, settings?.[o.id]);
    const { x, z } = equipmentCenter(o);
    const r = Math.hypot(w, d) / 2;
    b.minX = Math.min(b.minX, x - r);
    b.maxX = Math.max(b.maxX, x + r);
    b.minZ = Math.min(b.minZ, z - r);
    b.maxZ = Math.max(b.maxZ, z + r);
  }
  if (!Number.isFinite(b.minX))
    return { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
  return {
    minX: b.minX - MARGIN,
    maxX: b.maxX + MARGIN,
    minZ: b.minZ - MARGIN,
    maxZ: b.maxZ + MARGIN,
  };
}

/** Uniform scale that fits the layout (with its margin) into W×H with `pad` px around, centred. */
export function computeView(
  objects: SceneEquipment[],
  W: number,
  H: number,
  pad: number,
  settings?: SettingsMap,
): MinimapView {
  const b = layoutBounds(objects, settings);
  const scale = Math.min(
    (W - pad * 2) / (b.maxX - b.minX),
    (H - pad * 2) / (b.maxZ - b.minZ),
  );
  return {
    scale,
    ox: (W - (b.maxX - b.minX) * scale) / 2 - b.minX * scale,
    oz: (H - (b.maxZ - b.minZ) * scale) / 2 - b.minZ * scale,
  };
}

type DrawOptions = {
  colors: MinimapColors;
  doorWidthOf: (id: string) => number;
  /** 재생 중인 AMR 의 실시간 위치. 없으면 장면에 저장된 위치로 그린다. */
  live?: ReadonlyMap<string, { position: { x: number; z: number } }>;
  settings?: SettingsMap;
};

/**
 * Top-down 2D 배치도(바닥, 설비 풋프린트, 문, AMR)를 그린다. +X is right and +Z is down.
 * 카메라 표시와 지게차 같은 실시간 요소는 호출한 쪽이 위에 덧그린다. AMR 장면 오브젝트 id 집합을 돌려 준다.
 */
export function drawLayout(
  context: CanvasRenderingContext2D,
  objects: SceneEquipment[],
  { scale, ox, oz }: MinimapView,
  { colors, doorWidthOf, live, settings }: DrawOptions,
): Set<string> {
  const rect = (
    x: number,
    z: number,
    yaw: number,
    w: number,
    d: number,
    fill: string,
    stroke?: string,
  ) => {
    context.save();
    context.translate(ox + x * scale, oz + z * scale);
    context.rotate(-yaw);
    context.fillStyle = fill;
    context.fillRect((-w / 2) * scale, (-d / 2) * scale, w * scale, d * scale);
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = 1;
      context.strokeRect(
        (-w / 2) * scale,
        (-d / 2) * scale,
        w * scale,
        d * scale,
      );
    }
    context.restore();
  };
  for (const o of objects)
    if (o.kind === "floor" && o.floor)
      rect(
        o.x,
        o.z,
        o.yaw,
        o.floor.width,
        o.floor.depth,
        colors.floor,
        o.floor.wallHeight > 0 ? colors.wall : undefined,
      );
  const amrIds = new Set<string>();
  for (const o of objects) if (o.kind === "amr") amrIds.add(o.id);
  for (const o of objects) {
    if (o.kind === "floor") continue;
    if (o.kind === "door") {
      // Door: a gap in the wall line plus a thin marker across it.
      rect(
        o.x,
        o.z,
        o.yaw,
        doorWidthOf(o.id),
        0.5,
        "rgba(0,0,0,0.55)",
        CATEGORY.door.color,
      );
      continue;
    }
    if (o.kind === "amr") {
      const position = live?.get(o.id)?.position;
      const x = position?.x ?? o.x,
        z = position?.z ?? o.z;
      context.fillStyle = colors.amr;
      context.beginPath();
      context.arc(
        ox + x * scale,
        oz + z * scale,
        Math.max(2.5, 0.35 * scale),
        0,
        Math.PI * 2,
      );
      context.fill();
      continue;
    }
    const [w, d] = equipmentFootprint(o, settings?.[o.id]);
    const { x, z } = equipmentCenter(o);
    rect(
      x,
      z,
      o.yaw,
      w,
      d,
      o.kind in CATEGORY ? CATEGORY[o.kind as Category].color : colors.equipment,
    );
  }
  return amrIds;
}

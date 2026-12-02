import { SCANNER_CONFIG } from "@/constants/scanner";
import railInOutImage from "@/assets/images/rail_in_out.webp";
import railConditionImage from "@/assets/images/rail_condition.webp";
import agvImage from "@/assets/images/agv.webp";
import rackMobileImage from "@/assets/images/rack_m.webp";
import type { EquipmentKind, EquipmentSettings } from "@/types/layout";

export type AssetPreset = {
  id: string;
  label: string;
  /** Flyout section title (grouped in order of first appearance). */
  section?: string;
  description: string;
  /** Applied on top of the default settings when the object is placed. */
  settings?: Partial<EquipmentSettings>;
  /** Accent for grade-specific presets. */
  tone?: "normal" | "defect";
  /** Thumbnail key override (ThumbnailBaker), e.g. role-specific models. */
  thumbnail?: string;
  /** Places this kind instead of the category's (e.g. 컨디션 rail under 컨베이어). */
  kind?: EquipmentKind;
  /** Static card image (src/assets/images), preferred over the baked thumbnail. */
  image?: string;
};

/** Preset cards by EquipmentKind. Rail buttons are ASSET_RAIL_GROUPS (UI grouping only). */
export const ASSET_PRESETS: { kind: EquipmentKind; icon: string; presets: AssetPreset[] }[] = [
  {
    kind: "robot",
    icon: "Bot",
    presets: [
      { id: "all", section: "로봇 · 적재", label: "전체 집기", description: "모든 박스를 팔레트에 적재합니다.", settings: { robotRole: "palletize" } },
      { id: "normal", section: "로봇 · 적재", label: "정상품만", description: "정상 판정 박스만 적재합니다.", settings: { robotRole: "palletize", pickFilter: "normal" }, tone: "normal" },
      { id: "defect", section: "로봇 · 적재", label: "불량품만", description: "불량 판정 박스만 적재합니다.", settings: { robotRole: "palletize", pickFilter: "defect" }, tone: "defect" },
      { id: "depalletize", section: "로봇 · 하역", label: "하역 (디팔레타이징)", description: "하역 도크에 도착한 AMR 팔레트의 박스를 하나씩 가장 가까운 컨베이어(로봇 투입)에 올립니다.", settings: { robotRole: "depalletize" } },
      { id: "demo", section: "시험용", label: "데모 로봇암", description: "src/demo/models 의 데모 RobotArm.glb 를 쓰는 로봇입니다 (기존 로봇은 그대로). 적재 작업.", settings: { robotRole: "palletize", robotModel: "demo" } },
    ],
  },
  {
    kind: "conveyor",
    icon: "Boxes",
    presets: [
      { id: "default", section: "컨베이어", label: "기본", description: "박스를 투입·이송합니다." },
      { id: "inbound", section: "컨베이어", label: "입고", description: "입고 컨베이어입니다. 스태커 크레인과 연결하면 크레인 입고(P&D)로, 연결하지 않으면 일반 공정 입고로 쓰입니다. 길이는 뷰포트 끝단을 드래그해 조절합니다.", settings: { conveyorRole: "inbound" }, thumbnail: "conveyor-inbound", image: railInOutImage },
      { id: "outbound", section: "컨베이어", label: "출고", description: "출고 컨베이어입니다. 스태커 크레인과 연결하면 크레인 출고(P&D)로, 연결하지 않으면 일반 공정 출고로 쓰입니다. 길이는 뷰포트 끝단을 드래그해 조절합니다.", settings: { conveyorRole: "outbound" }, thumbnail: "conveyor-outbound", image: railInOutImage },
      { id: "condition", section: "컨베이어", label: "컨디션", description: "팔레트를 좌우 로봇 리프트로 분배합니다.", kind: "rail", image: railConditionImage },
    ],
  },
  {
    kind: "scanner",
    icon: "ScanLine",
    presets: [
      { id: "default", section: "스캐너", label: "기본", description: `불량률 ${SCANNER_CONFIG.defaultDefectRate * 100}%` },
      { id: "strict", section: "스캐너", label: "불량 다발", description: "불량률 30%", settings: { defectRate: 0.3 }, tone: "defect" },
    ],
  },
  {
    kind: "pallet",
    icon: "Package",
    presets: [
      { id: "normal", section: "팔레트 적재 위치", label: "정상품 적재", description: "정상품을 받는 적재 위치입니다.", tone: "normal" },
      { id: "defect", section: "팔레트 적재 위치", label: "불량품 적재", description: "불량품을 받는 적재 위치입니다.", settings: { grade: "defect" }, tone: "defect" },
    ],
  },
  {
    kind: "amr",
    icon: "Truck",
    presets: [
      { id: "default", section: "AMR", label: "AMR", description: "완성 팔레트를 팔레트 적치장·랙으로 운반합니다." },
      { id: "shuttle", section: "AMR", label: "셔틀 AMR", description: "팔레트를 싣고 로봇 적재 위치와 서비스 도크를 오갑니다. 에디터에서 팔레트를 AMR 위에 놓으면 장착됩니다.", settings: { amrRole: "shuttle" }, thumbnail: "shuttle" },
      { id: "agv", section: "AGV", label: "AGV", description: "Moving Rack(Rack_m) 아래로 들어가 들어 올려 랙 구역으로 옮깁니다.", settings: { amrRole: "agv" }, thumbnail: "agv", image: agvImage },
      { id: "forklift", section: "Forklift", label: "Forklift", description: "포크로 랙의 팔레트를 들어 꺼내 문 밖으로 반출합니다.", settings: { amrRole: "forklift" } },
      { id: "serviceForklift", section: "Forklift", label: "이동식 랙 적재", description: "AMR의 만재 팔레트를 내려 Moving Rack(Rack_m)에 적재합니다.", settings: { amrRole: "forklift", forkliftTask: "mobileRack" } },
      { id: "palletSwapForklift", section: "Forklift", label: "팔레트 교체", description: "빈 팔레트 적치장에서 빈 팔레트를 AMR에 올리고, 비운 팔레트를 회수합니다.", settings: { amrRole: "forklift", forkliftTask: "palletSwap" } },
      { id: "rackForklift", section: "Forklift", label: "이동식 랙 반입·출고", description: "Moving Rack의 팔레트를 고정 랙에 적재합니다.", settings: { amrRole: "forklift", forkliftTask: "rack" } },
      { id: "carrierForklift", section: "Forklift", label: "하역", description: "포크 위 팔레트에 로봇 적재를 받고, 다 차면 랙에 적재한 뒤 빈 팔레트를 가져와 복귀합니다.", settings: { amrRole: "forklift", forkliftTask: "unload" } },
    ],
  },
  {
    kind: "dock",
    icon: "MapPin",
    presets: [
      { id: "palletSource", section: "빈 팔레트 적치장", label: "빈 팔레트 적치장", description: "빈 팔레트 스택. 지게차가 여기서 빈 팔레트를 집고 회수한 빈 팔레트를 쌓습니다. (하역·교체·출고 위치는 로봇/지게차/AMR 설정에서 바닥 클릭으로 지정)", settings: { dockRole: "palletSource" }, thumbnail: "dock-palletSource" },
    ],
  },
  {
    kind: "rack",
    icon: "Warehouse",
    presets: [
      { id: "any", section: "고정 랙", label: "전체", description: "모든 팔레트를 보관합니다." },
      { id: "normal", section: "고정 랙", label: "정상품 전용", description: "정상품 적재 팔레트만 보관합니다.", settings: { acceptGrade: "normal" }, tone: "normal" },
      { id: "defect", section: "고정 랙", label: "불량품 전용", description: "불량품 적재 팔레트만 보관합니다.", settings: { acceptGrade: "defect" }, tone: "defect" },
      { id: "mobile", section: "Moving Rack", label: "Moving Rack", description: "Forklift가 채우고 AGV가 들어 옮기는 이동식 랙(Rack_m)입니다. 고정 랙과 별개 오브젝트입니다.", settings: { rackType: "mobile" }, thumbnail: "rack-mobile", image: rackMobileImage },
      { id: "asrs", section: "AS/RS", label: "AS/RS 랙", description: "스태커 크레인만 넣고 빼는 다단 랙입니다 (bay·단·깊이는 설정). 임시 모델입니다.", settings: { rackType: "asrs" }, thumbnail: "rack-asrs" },
    ],
  },
  {
    kind: "crane",
    icon: "Warehouse",
    presets: [{ id: "default", section: "스태커 크레인", label: "스태커 크레인", description: "AS/RS 랙 통로를 오가며 팔레트를 넣고 뺍니다. 임시 모델입니다 (StackerCrane.glb 없음)." }],
  },
  {
    kind: "door",
    icon: "DoorOpen",
    presets: [
      { id: "closed", section: "문", label: "롤러 셔터 (닫힘)", description: "4 × 4.5 m. 벽 근처(0.5 m)에 놓으면 벽에 붙고 개구부가 뚫립니다.", settings: { doorOpen: false } },
      { id: "open", section: "문", label: "롤러 셔터 (열림)", description: "열린 상태로 시작합니다.", settings: { doorOpen: true } },
    ],
  },
  {
    kind: "floor",
    icon: "BrickWall",
    presets: [{ id: "default", section: "바닥/벽", label: "바닥/벽", description: "바닥을 드래그해 영역 지정 → 마우스로 벽 높이 → 클릭 확정 (Esc: 벽 없이 확정)" }],
  },
];

export type AssetRailGroupId = "machine" | "conveyor" | "vehicle" | "rack" | "wall-door";

export type AssetRailEntry = {
  kind: EquipmentKind;
  presets: AssetPreset[];
};

export type AssetRailGroup = {
  id: AssetRailGroupId;
  label: string;
  icon: string;
  entries: AssetRailEntry[];
};

/**
 * One card per distinct model. Presets that share a mesh and differ only by role (입고/출고 conveyor, AMR/셔틀,
 * forklift tasks, rack grades, pallet grades, door open/closed, robot pick filters) collapse into one card that
 * places the representative preset; the role is then chosen in the object inspector (EquipmentChoiceSetting).
 * ASSET_PRESETS keeps every preset so company filters and templates are unchanged.
 */
function card(kind: EquipmentKind, id: string, label: string): AssetPreset[] {
  const preset = ASSET_PRESETS.find((group) => group.kind === kind)?.presets.find((item) => item.id === id);
  // Representative card: no role accent; the label names the model, not the role.
  return preset ? [{ ...preset, label, section: undefined, tone: undefined }] : [];
}

/** Asset sections (order = panel order). UI grouping only; placement still uses each preset's EquipmentKind. */
export const ASSET_RAIL_GROUPS: AssetRailGroup[] = [
  {
    id: "machine",
    label: "Machine",
    icon: "RobotArm",
    entries: [
      { kind: "robot", presets: [...card("robot", "all", "로봇암"), ...card("robot", "demo", "데모 로봇암")] },
      { kind: "scanner", presets: card("scanner", "default", "스캐너") },
      { kind: "crane", presets: card("crane", "default", "스태커 크레인") },
    ],
  },
  {
    id: "conveyor",
    label: "Conveyor",
    icon: "TrainTrack",
    entries: [
      {
        kind: "conveyor",
        presets: [
          ...card("conveyor", "default", "컨베이어"),
          // rail_in_out.glb: 입고/출고는 같은 모델. 배치 후 인스펙터 '용도'에서 고른다
          ...card("conveyor", "inbound", "입출고 컨베이어"),
          ...card("conveyor", "condition", "컨디션 레일"),
        ],
      },
    ],
  },
  {
    id: "vehicle",
    label: "Vehicle",
    icon: "Truck",
    entries: [
      {
        kind: "amr",
        presets: [
          // AMR.glb: 팔레트/셔틀/출하 AMR 은 인스펙터 '역할'에서
          ...card("amr", "default", "AMR"),
          ...card("amr", "agv", "AGV"),
          // Forklift.glb: 작업(이동식 랙 적재·팔레트 교체·반입출고·하역)은 '지게차 설정'에서
          ...card("amr", "forklift", "Forklift"),
        ],
      },
    ],
  },
  {
    id: "rack",
    label: "Rack",
    icon: "ShelvingUnit",
    entries: [
      {
        kind: "rack",
        presets: [
          // Rack.glb: 전체/정상품/불량품 전용은 '수신 용도'에서
          ...card("rack", "any", "고정 랙"),
          ...card("rack", "mobile", "Moving Rack"),
          ...card("rack", "asrs", "AS/RS 랙"),
        ],
      },
      // pallet.glb: 정상품/불량품 적재는 팔레트 설정에서
      { kind: "pallet", presets: card("pallet", "normal", "팔레트 적재 위치") },
      { kind: "dock", presets: card("dock", "palletSource", "빈 팔레트 적치장") },
    ],
  },
  {
    id: "wall-door",
    label: "Wall/Door",
    icon: "BrickWall",
    entries: [
      { kind: "floor", presets: card("floor", "default", "바닥/벽") },
      // door.glb: 열림/닫힘은 문 설정에서
      { kind: "door", presets: card("door", "closed", "롤러 셔터 문") },
    ],
  },
];

export const ASSET_RAIL_GROUP_IDS: readonly AssetRailGroupId[] = ASSET_RAIL_GROUPS.map((group) => group.id);

export function isAssetRailGroupId(value: unknown): value is AssetRailGroupId {
  return typeof value === "string" && (ASSET_RAIL_GROUP_IDS as readonly string[]).includes(value);
}

/**
 * Built-in preset by the kind it places and its id (server assets name one by kind + preset).
 * A preset with a `kind` override (컨디션 rail under 컨베이어) is found by its override kind.
 */
export function findPlacementPreset(kind: string, presetId: string | null | undefined): { kind: EquipmentKind; preset: AssetPreset } | null {
  for (const group of ASSET_PRESETS) {
    for (const preset of group.presets) {
      const placeKind = preset.kind ?? group.kind;
      if (placeKind !== kind) continue;
      if (presetId ? preset.id === presetId : true) return { kind: placeKind, preset };
    }
  }
  return null;
}
/** Rail group that shows this kind (pending highlight, shortcuts). `rail` is a conveyor preset override. */
export function railGroupIdForKind(kind: EquipmentKind): AssetRailGroupId | null {
  if (kind === "rail") return "conveyor";
  for (const group of ASSET_RAIL_GROUPS) {
    if (group.entries.some((entry) => entry.kind === kind)) return group.id;
  }
  return null;
}

/** Key into the baked thumbnails (ThumbnailBaker); null = no model (drawn as an icon). */
/** Thumbnail key of a placed object (info panel), from its kind and role settings; matches the asset cards. */
export function objectThumbnailKey(kind: EquipmentKind, settings?: Partial<EquipmentSettings>) {
  if (kind === "floor") return null;
  if (kind === "amr" && (settings?.amrRole === "forklift" || settings?.amrRole === "rack")) return "forklift";
  if (kind === "amr" && (settings?.amrRole === "agv" || settings?.amrRole === "shuttle")) return settings.amrRole;
  if (kind === "rack" && settings?.rackType === "mobile") return "rack-mobile";
  if (kind === "rack" && settings?.rackType === "asrs") return "rack-asrs";
  if (kind === "conveyor" && settings?.conveyorRole === "ship") return "conveyor-outbound";
  if (kind === "conveyor" && (settings?.conveyorRole === "inbound" || settings?.conveyorRole === "outbound")) return `conveyor-${settings.conveyorRole}`;
  if (kind === "dock" && settings?.dockRole && settings.dockRole !== "ship") return `dock-${settings.dockRole}`;
  if (kind === "dock") return settings?.dockRole === "unload" ? "dock-unload" : settings?.acceptGrade === "defect" ? "dock-defect" : "dock";
  return kind;
}
/** Static images (rendered from the GLB) that win over the baked thumbnail, which may bake the procedural fallback. */
export const STATIC_THUMBNAILS: Record<string, string> = { agv: agvImage, "rack-mobile": rackMobileImage, "conveyor-inbound": railInOutImage, "conveyor-outbound": railInOutImage, rail: railConditionImage };
export function thumbnailKey(kind: EquipmentKind, preset: AssetPreset) {
  if (kind === "floor") return null;
  if (preset.thumbnail) return preset.thumbnail;
  if (kind === "amr" && preset.settings?.amrRole === "forklift") return "forklift";
  if (kind === "dock") return preset.tone === "defect" ? "dock-defect" : "dock";
  if (kind === "door") return "door";
  return kind;
}

import { ASSET_PRESETS, ASSET_RAIL_GROUPS } from "@/constants/assetPresets";
import type { AssetPreset, AssetRailGroupId } from "@/constants/assetPresets";
import { SCENE_TEMPLATES } from "@/constants/sceneTemplates";
import type { AssetPresetRef, CompanyCatalog, CompanyId } from "@/types/company";
import type { EquipmentKind } from "@/types/layout";
import type { SceneTemplate } from "@/types/sceneTemplate";

/** Hyundai WIA 전용 장비: 데모 로봇암, AS/RS 랙, 스태커 크레인, 크레인 입출고 컨베이어 */
const HYUNDAI_WIA_ASSETS: AssetPresetRef[] = [
  { kind: "robot", presetIds: ["demo"] },
  { kind: "rack", presetIds: ["asrs"] },
  { kind: "crane", presetIds: ["default"] },
  { kind: "conveyor", presetIds: ["inbound", "outbound"] },
];

/** SCENE_TEMPLATES의 실제 id (파일명 11, 12와 별개) */
const HYUNDAI_WIA_TEMPLATE_IDS = ["demo-asrs-crane", "demo-car-door-asrs"] as const;

/** Grapicar 에서 빼는 항목. 입고/출고 컨베이어는 양사 공용이므로 여기에 넣지 않는다. */
const HYUNDAI_WIA_EXCLUSIVE: AssetPresetRef[] = [
  { kind: "robot", presetIds: ["demo"] },
  { kind: "rack", presetIds: ["asrs"] },
  { kind: "crane", presetIds: ["default"] },
];

function exclusivePresetIds(): Map<EquipmentKind, Set<string>> {
  const blocked = new Map<EquipmentKind, Set<string>>();
  for (const ref of HYUNDAI_WIA_EXCLUSIVE) {
    blocked.set(ref.kind, new Set(ref.presetIds ?? []));
  }
  return blocked;
}

/** Grapicar: 전체 프리셋에서 Hyundai WIA 전용 장비를 뺀 나머지 */
function grapicarAssets(): AssetPresetRef[] {
  const blockedByKind = exclusivePresetIds();
  const allowed: AssetPresetRef[] = [];
  for (const group of ASSET_PRESETS) {
    const blocked = blockedByKind.get(group.kind);
    const presetIds = group.presets
      .map((preset) => preset.id)
      .filter((id) => !blocked?.has(id));
    if (presetIds.length) allowed.push({ kind: group.kind, presetIds });
  }
  return allowed;
}

function grapicarTemplateIds(): string[] {
  const wiaIds = new Set<string>(HYUNDAI_WIA_TEMPLATE_IDS);
  return SCENE_TEMPLATES.map((template) => template.id).filter((id) => !wiaIds.has(id));
}

export const COMPANY_CATALOGS: Record<CompanyId, CompanyCatalog> = {
  grapicar: {
    id: "grapicar",
    name: "Grapicar",
    description: "기존 공장 시뮬레이터 기본 장비 세트입니다.",
    allowedAssets: grapicarAssets(),
    allowedTemplateIds: grapicarTemplateIds(),
  },
  "hyundai-wia": {
    id: "hyundai-wia",
    name: "Hyundai WIA",
    description: "데모 로봇암·AS/RS 랙·스태커 크레인·입하/출고 컨베이어 전용 세트입니다.",
    allowedAssets: HYUNDAI_WIA_ASSETS,
    allowedTemplateIds: [...HYUNDAI_WIA_TEMPLATE_IDS],
  },
};

export function getCompanyCatalog(companyId: CompanyId): CompanyCatalog {
  return COMPANY_CATALOGS[companyId];
}

export function isPresetAllowed(
  catalog: CompanyCatalog,
  kind: EquipmentKind,
  presetId: string,
): boolean {
  const ref = catalog.allowedAssets.find((entry) => entry.kind === kind);
  if (!ref) return false;
  return !ref.presetIds || ref.presetIds.includes(presetId);
}

export type CatalogAssetGroup = {
  id: AssetRailGroupId;
  label: string;
  icon: string;
  entries: { kind: EquipmentKind; presets: AssetPreset[] }[];
};

/** 허용 프리셋이 1개 이상인 레일 그룹만 남긴 AssetRail 목록 */
export function filterCatalogAssetGroups(catalog: CompanyCatalog): CatalogAssetGroup[] {
  return ASSET_RAIL_GROUPS.map((group) => ({
    ...group,
    entries: group.entries
      .map((entry) => ({
        ...entry,
        presets: entry.presets.filter((preset) => isPresetAllowed(catalog, entry.kind, preset.id)),
      }))
      .filter((entry) => entry.presets.length > 0),
  })).filter((group) => group.entries.length > 0);
}

export function filterCatalogTemplates(catalog: CompanyCatalog): SceneTemplate[] {
  const allowed = new Set(catalog.allowedTemplateIds);
  return SCENE_TEMPLATES.filter((template) => allowed.has(template.id));
}

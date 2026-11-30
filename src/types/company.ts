import type { EquipmentKind } from "@/types/layout";

export type CompanyId = "grapicar" | "hyundai-wia";

export type AssetPresetRef = {
  kind: EquipmentKind;
  /** 생략 시 해당 kind의 모든 프리셋 허용 */
  presetIds?: string[];
};

export type CompanyCatalog = {
  id: CompanyId;
  name: string;
  description: string;
  /** AssetRail에 노출할 장비 종류 및 프리셋 목록 */
  allowedAssets: AssetPresetRef[];
  /** TemplateFlyout에 노출할 템플릿 id 목록 */
  allowedTemplateIds: string[];
  /** 진입 시 자동 로드할 기본 템플릿. 생략하면 빈 씬으로 시작한다. */
  defaultTemplateId?: string;
};

export const COMPANY_IDS = ["grapicar", "hyundai-wia"] as const satisfies readonly CompanyId[];

export function isCompanyId(value: unknown): value is CompanyId {
  return value === "grapicar" || value === "hyundai-wia";
}

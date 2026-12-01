import type { CompanyId } from "@/types/company";
import type { SceneTemplate } from "@/types/sceneTemplate";

export const PROJECT_SCHEMA_VERSION = 1;

/** 저장소 템플릿 04/05. 앱 내장 템플릿은 유지하고, 자동 마이그레이션에서는 건너뛴다. */
export const SKIP_MIGRATION_TEMPLATE_IDS = ["factory-glb", "factory-glb-rail"] as const;

export type ProjectManifest = {
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  companyId?: CompanyId;
  mainScene: string;
  sourceTemplateId?: string;
  thumbnail?: string;
};

export type ProjectSummary = {
  path: string;
  name: string;
  id: string;
  companyId: CompanyId | null;
  sourceTemplateId: string | null;
  createdAt: string;
  updatedAt: string;
  mainScene: string;
  openedAt?: string;
  thumbnail?: string;
};

export type ProjectOpenResult = ProjectSummary & {
  scene: SceneTemplate;
  manifest: ProjectManifest;
};

export type ProjectIpcResult<T> = { ok: true; data: T } | { ok: false; error: string };

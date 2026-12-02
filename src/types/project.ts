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
  /** 프로젝트가 쓰는 서버 에셋(이 프로젝트의 Assets 폴더). 없으면 서버 에셋을 쓰지 않는 프로젝트 */
  assets?: ProjectAssetRef[];
};

/**
 * 서버 에셋 참조. 이 프로젝트의 Assets/<id>@<version>/ 폴더를 가리킨다 (다른 프로젝트와 공유하지 않는다).
 * sha256(받은 GLB 평문 해시)·keyId(암호화 키 id)는 저장할 때 meta.json 에서 채운다.
 */
export type ProjectAssetRef = {
  id: string;
  version: string;
  sha256?: string;
  keyId?: string;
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
  /** 미니맵(배치도) 썸네일 */
  thumbnail?: string;
  /** 호버용 턴테이블 이미지(turntable.webp)가 있는지. 이미지는 호버할 때 따로 읽는다 */
  hasTurntable?: boolean;
};

export type ProjectOpenResult = ProjectSummary & {
  scene: SceneTemplate;
  manifest: ProjectManifest;
};

export type ProjectIpcResult<T> = { ok: true; data: T } | { ok: false; error: string };

import type { CompanyId } from "@/types/company";

/** Factory Simulator Server 계정 (GET /api/auth/me). 서버 src/assets/asset.types.ts AuthAccount 미러 */
export type ServerAccount = {
  id: string;
  username: string;
  /** 서버 회사 id (예: grapicar, wia). 앱 회사 id 는 ServerSession.appCompanyId */
  companyId: string;
  displayName: string | null;
  allAssets: boolean;
};

/** 메인 프로세스가 넘겨 주는 로그인 상태. 토큰은 포함하지 않는다 */
export type ServerSession = {
  account: ServerAccount;
  /** 앱에서 쓰는 회사 id. 지원하지 않는 서버 회사면 null */
  appCompanyId: CompanyId | null;
  serverUrl: string;
  /** 이번 실행에서 서버에 확인했는지. 서버가 꺼져 있으면 false */
  verified: boolean;
  /** 토큰을 암호화해 디스크에 저장했는지 */
  persisted: boolean;
};

/** GET /api/assets 항목 (URL 은 메인 프로세스만 쓴다) */
export type ServerAsset = {
  id: string;
  name: string;
  /** 에셋 패널 구역: machine | conveyor | vehicle | rack | wall-door */
  category: string;
  /** 앱 EquipmentKind. 모르는 값이면 배치하지 않는다 */
  kind: string;
  /** 앱 기본 프리셋 id (ASSET_PRESETS) */
  preset: string | null;
  version: string;
  sizeBytes: number;
  updatedAt: string;
  /** 서버 썸네일 리비전 (파일 mtime ms). 없으면 캐시를 믿지 않는다 */
  thumbnailRev: string | null;
  /** model.glb SHA-256 (hex). 같은 버전에서 파일이 바뀌면 이 값으로 다시 받는다 */
  fileRev: string | null;
};

/** 지금 열린 프로젝트의 Assets/<id>@<version>/ 에 받아 둔 에셋 (model.bin 은 암호화되어 있다) */
export type CachedServerAsset = {
  id: string;
  version: string;
  name: string;
  category: string;
  kind: string;
  preset: string | null;
  sizeBytes: number;
  downloadedAt: string;
  /** 받은 GLB(평문)의 SHA-256. 서버 fileRev 와 다르면 오래된 모델 */
  sha256: string | null;
  /** 암호화에 쓴 서버 키 id (UTC 연-월) */
  keyId: string;
  /** 받을 때 저장한 썸네일 리비전. 없거나 서버 값과 다르면 오래된 썸네일 */
  thumbnailRev: string | null;
  /** 폴더 안 썸네일 파일 이름 (예: thumbnail.webp) */
  thumbnail: string | null;
  /** 에셋 폴더 절대 경로 */
  path: string;
  /** 암호화된 model.bin 절대 경로 */
  modelPath: string;
};

/** 프로젝트 manifest.assets 항목 */
export type ProjectServerAssetRef = {
  id: string;
  version: string;
  /** 받은 GLB(평문)의 SHA-256 */
  sha256?: string;
  keyId?: string;
};

/** server:asset-cache-status 응답. 편집기 창의 프로젝트 기준 (매니저 창이면 projectId·root 가 null) */
export type ServerAssetCacheStatus = {
  companyId: string;
  /** <프로젝트>/Assets */
  root: string | null;
  projectId: string | null;
  assets: CachedServerAsset[];
  /** 저장된 manifest.assets */
  required: ProjectServerAssetRef[];
};

export type ServerAssetDownloadProgress = {
  id: string;
  version: string;
  received: number;
  total: number;
  done: boolean;
  error?: string;
};

/** 프로젝트를 열 때 에셋 준비 진행 (check: 확인 중, download: 받는 중) */
export type ServerAssetPrepareProgress = {
  phase: "check" | "download" | "done";
  /** 1부터. check 는 전체 에셋 기준, download 는 받을 에셋 기준 */
  index: number;
  total: number;
  id?: string;
  name?: string;
  received?: number;
  bytes?: number;
};

/** 프로젝트를 열 때 에셋 준비 결과. failed 는 편집기가 기본 모델과 Download 안내로 대신하는 에셋 */
export type ServerAssetPrepareResult = {
  state: "none" | "done" | "offline" | "no-session" | "no-project";
  total: number;
  ready: number;
  downloaded: number;
  failed: { id: string; version: string; name?: string; reason: "no-session" | "offline" | "key-denied" | "not-on-server" | "version-changed" | "error" }[];
};

/** unauthorized: 자격 증명 오류·만료, unreachable: 서버 연결 실패 */
export type ServerErrorCode =
  | "unauthorized"
  | "unreachable"
  | "not-found"
  | "http"
  | "invalid"
  | "unsupported-company"
  /** 프로젝트를 연 편집기 창이 아니다 */
  | "no-project"
  /** 서버가 에셋 키를 거절했다 (권한 없음·다른 계정) */
  | "key-denied"
  /** 받은 파일 해시가 서버와 다르다 */
  | "corrupted"
  | "error";

export type ServerIpcResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: ServerErrorCode };

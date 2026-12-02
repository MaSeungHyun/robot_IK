import type {
  CachedServerAsset,
  ServerAsset,
  ServerAssetCacheStatus,
  ServerAssetDownloadProgress,
  ServerAssetPrepareProgress,
  ServerAssetPrepareResult,
  ServerErrorCode,
  ServerIpcResult,
  ServerSession,
} from "@/types/server";

/** 서버 IPC 실패. code 로 자격 증명 오류와 연결 실패를 나눈다 */
export class ServerRequestError extends Error {
  readonly code: ServerErrorCode;

  constructor(message: string, code: ServerErrorCode = "error") {
    super(message);
    this.name = "ServerRequestError";
    this.code = code;
  }
}

function api() {
  return typeof window === "undefined" ? undefined : window.electronApp?.server;
}

/** 일렉트론 preload 가 서버 API 를 노출했는지. 웹 미리보기에서는 false */
export function isServerApiAvailable() {
  return Boolean(api());
}

async function unwrap<T>(promise: Promise<ServerIpcResult<T>> | undefined): Promise<T> {
  if (!promise) throw new ServerRequestError("이 환경에서는 서버에 연결할 수 없습니다.", "unreachable");
  const result = await promise;
  if (!result.ok) throw new ServerRequestError(result.error, result.code ?? "error");
  return result.data;
}

export const serverClient = {
  login: (username: string, password: string) => unwrap<ServerSession>(api()?.login({ username, password })),
  /** 서버가 켜져 있는지. 실패하면 false */
  ping: () => unwrap<boolean>(api()?.ping()).catch(() => false),
  logout: () => unwrap<null>(api()?.logout()),
  session: () => unwrap<ServerSession | null>(api()?.session()),
  listAssets: () => unwrap<{ companyId: string; items: ServerAsset[] }>(api()?.assetsList()),
  thumbnail: (id: string, version: string, thumbnailRev?: string | null) =>
    unwrap<string | null>(api()?.assetThumbnail({ id, version, thumbnailRev })),
  download: (id: string) => unwrap<CachedServerAsset>(api()?.assetDownload({ id })),
  /** 지금 편집기 프로젝트에 받은 에셋과 manifest.assets */
  cacheStatus: () => unwrap<ServerAssetCacheStatus>(api()?.assetCacheStatus()),
  /** 이 프로젝트 Assets/<id>@<version> 폴더만 지운다 */
  remove: (id: string, version: string) =>
    unwrap<ServerAssetCacheStatus>(api()?.assetDelete({ id, version })),
  onDownloadProgress: (callback: (progress: ServerAssetDownloadProgress) => void) =>
    api()?.onDownloadProgress(callback) ?? (() => {}),
  /** 프로젝트를 열 때 이 프로젝트가 쓰는 에셋을 확인하고 없는 것을 받는다 */
  prepare: (refs: { id: string; version: string }[]) => unwrap<ServerAssetPrepareResult>(api()?.assetsPrepare({ refs })),
  onPrepareProgress: (callback: (progress: ServerAssetPrepareProgress) => void) =>
    api()?.onPrepareProgress(callback) ?? (() => {}),
};
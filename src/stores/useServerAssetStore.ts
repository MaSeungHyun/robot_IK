import { create } from "zustand";
import { isServerApiAvailable, serverClient, ServerRequestError } from "@/domain/server/serverClient";
import type { CachedServerAsset, ProjectServerAssetRef, ServerAsset, ServerErrorCode } from "@/types/server";

/** 카드 상태. update: 예전 버전만 받아 둠 */
export type ServerAssetState = "none" | "downloading" | "downloaded" | "update";

type DownloadProgress = { received: number; total: number };

interface ServerAssetStore {
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  errorCode: ServerErrorCode | null;
  /** 서버 회사 id */
  companyId: string | null;
  items: ServerAsset[];
  /** 지금 열린 프로젝트(Assets/)에 받은 에셋. 다른 프로젝트에서 받은 것은 들어오지 않는다 */
  cached: CachedServerAsset[];
  /** 이 편집기 창의 프로젝트 id. 매니저 창이면 null */
  projectId: string | null;
  /** 저장된 manifest.assets (이 프로젝트가 쓰는 서버 에셋) */
  required: ProjectServerAssetRef[];
  /** `${id}@${version}` → data URL. null 이면 썸네일 없음 */
  thumbnails: Record<string, string | null>;
  /** 진행 중인 다운로드 (에셋 id 기준) */
  downloads: Record<string, DownloadProgress>;
  /** 다운로드 실패 메시지 (에셋 id 기준) */
  downloadErrors: Record<string, string>;
  /** 프로젝트의 받은 에셋을 읽었는지 (Assets 패널·배치된 모델이 한 번 읽는다) */
  cacheLoaded: boolean;
  refresh: () => Promise<void>;
  /** 받아 둔 에셋만 다시 읽는다 (서버 목록 요청 없음, 오프라인에서도 동작) */
  loadCache: () => Promise<void>;
  /** 받은 에셋을 처음부터 다시 읽는다 (프로젝트를 열며 에셋을 받은 직후) */
  reloadCache: () => Promise<void>;
  /** 프로젝트를 열 때 준비하지 못한 에셋 `${id}@${version}`. 받은 파일이 있어도 풀 수 없으니 기본 모델로 그린다 */
  unusable: Record<string, true>;
  markUnusable: (keys: readonly string[]) => void;
  loadThumbnail: (id: string, version: string, thumbnailRev?: string | null) => void;
  download: (id: string) => Promise<void>;
  /** 여러 에셋을 차례로 받는다 (프로젝트에 필요한 에셋 모두 받기) */
  downloadMany: (ids: readonly string[]) => Promise<void>;
  /** 이 프로젝트에서 받은 에셋 폴더(id@version)를 지운다 */
  remove: (id: string, version: string) => Promise<void>;
  reset: () => void;
}

const thumbnailRequests = new Set<string>();
let cacheRequest: Promise<void> | null = null;
let progressSubscribed = false;

/** 썸네일 메모 키. 리비전이 있으면 같이 넣어, 같은 버전의 새 썸네일이 이전 이미지를 재사용하지 않게 한다 */
export function serverAssetKey(id: string, version: string, thumbnailRev?: string | null) {
  return thumbnailRev ? `${id}@${version}.${thumbnailRev}` : `${id}@${version}`;
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "알 수 없는 오류가 발생했습니다.";
}

function omit<T>(record: Record<string, T>, key: string) {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

export const useServerAssetStore = create<ServerAssetStore>((set, get) => {
  const subscribeProgress = () => {
    if (progressSubscribed || !isServerApiAvailable()) return;
    progressSubscribed = true;
    serverClient.onDownloadProgress((progress) => {
      if (progress.done) return;
      set((state) => ({
        downloads: { ...state.downloads, [progress.id]: { received: progress.received, total: progress.total } },
      }));
    });
  };

  return {
    status: "idle",
    error: null,
    errorCode: null,
    companyId: null,
    items: [],
    cached: [],
    projectId: null,
    required: [],
    thumbnails: {},
    downloads: {},
    downloadErrors: {},
    cacheLoaded: false,
    unusable: {},

    loadCache: async () => {
      if (!isServerApiAvailable() || get().cacheLoaded) return;
      if (cacheRequest) return cacheRequest;
      cacheRequest = (async () => {
        try {
          const cache = await serverClient.cacheStatus();
          set({
            cached: cache.assets,
            companyId: cache.companyId,
            projectId: cache.projectId,
            required: cache.required,
            cacheLoaded: true,
          });
        } catch {
          // 로그인 확인 전이거나 서버 세션 오류: 지금은 기본 모델로 보이되, 다음 호출(패널을 열 때 등)에서 다시 읽는다.
          // 예전에는 실패해도 "읽음"으로 표시해 이후 다시 읽지 않아 받은 모델이 계속 기본 모델로 보였다.
          set({ cached: [], required: [] });
        } finally {
          cacheRequest = null;
        }
      })();
      return cacheRequest;
    },

    reloadCache: async () => {
      if (!isServerApiAvailable()) return;
      if (cacheRequest) await cacheRequest;
      set({ cacheLoaded: false });
      await get().loadCache();
    },

    markUnusable: (keys) => {
      set({ unusable: Object.fromEntries(keys.map((key) => [key, true as const])) });
    },

    refresh: async () => {
      if (!isServerApiAvailable()) {
        set({ status: "error", error: "이 환경에서는 서버에 연결할 수 없습니다.", errorCode: "unreachable" });
        return;
      }
      subscribeProgress();
      set({ status: "loading", error: null, errorCode: null });
      try {
        // 목록을 먼저 받아 오래된 받은 썸네일을 갱신한 뒤, 캐시 상태를 읽는다
        const list = await serverClient.listAssets();
        const cache = await serverClient.cacheStatus();
        set({
          status: "ready",
          companyId: list.companyId,
          items: list.items,
          cached: cache.assets,
          projectId: cache.projectId,
          required: cache.required,
          cacheLoaded: true,
        });
      } catch (error) {
        set({
          status: "error",
          error: messageOf(error),
          errorCode: error instanceof ServerRequestError ? error.code : "error",
        });
      }
    },

    loadThumbnail: (id, version, thumbnailRev) => {
      const key = serverAssetKey(id, version, thumbnailRev);
      if (key in get().thumbnails || thumbnailRequests.has(key)) return;
      thumbnailRequests.add(key);
      void serverClient
        .thumbnail(id, version, thumbnailRev)
        .then((url) => set((state) => ({ thumbnails: { ...state.thumbnails, [key]: url } })))
        .catch(() => set((state) => ({ thumbnails: { ...state.thumbnails, [key]: null } })))
        .finally(() => thumbnailRequests.delete(key));
    },

    download: async (id) => {
      if (get().downloads[id]) return;
      subscribeProgress();
      const item = get().items.find((entry) => entry.id === id);
      set((state) => ({
        downloads: { ...state.downloads, [id]: { received: 0, total: item?.sizeBytes ?? 0 } },
        downloadErrors: omit(state.downloadErrors, id),
      }));
      try {
        const asset = await serverClient.download(id);
        set((state) => ({
          cached: [...state.cached.filter((entry) => !(entry.id === asset.id && entry.version === asset.version)), asset],
          downloads: omit(state.downloads, id),
          unusable: omit(state.unusable, `${asset.id}@${asset.version}`) as Record<string, true>,
        }));
      } catch (error) {
        set((state) => ({
          downloads: omit(state.downloads, id),
          downloadErrors: { ...state.downloadErrors, [id]: messageOf(error) },
        }));
      }
    },

    downloadMany: async (ids) => {
      for (const id of ids) {
        await get().download(id);
      }
    },

    remove: async (id, version) => {
      const cache = await serverClient.remove(id, version);
      set((state) => ({
        cached: cache.assets,
        required: cache.required,
        projectId: cache.projectId,
        companyId: cache.companyId,
        cacheLoaded: true,
        downloadErrors: omit(state.downloadErrors, id),
      }));
    },

    reset: () => {
      thumbnailRequests.clear();
      set({
        status: "idle",
        error: null,
        errorCode: null,
        companyId: null,
        items: [],
        cached: [],
        projectId: null,
        required: [],
        thumbnails: {},
        downloads: {},
        downloadErrors: {},
        cacheLoaded: false,
        unusable: {},
      });
    },
  };
});

/** 서버 에셋 하나의 카드 상태 */
export function serverAssetState(
  item: ServerAsset,
  cached: readonly CachedServerAsset[],
  downloads: Record<string, DownloadProgress>,
): ServerAssetState {
  if (downloads[item.id]) return "downloading";
  const versions = cached.filter((entry) => entry.id === item.id);
  const current = versions.find((entry) => entry.version === item.version);
  if (current) {
    if (item.fileRev && current.sha256 && current.sha256 !== item.fileRev) return "update";
    return "downloaded";
  }
  return versions.length > 0 ? "update" : "none";
}

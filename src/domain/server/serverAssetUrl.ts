import { useEffect } from "react";
import type { EquipmentSettings } from "@/types/layout";
import { useServerAssetStore } from "@/stores/useServerAssetStore";

/** electron/serverClient.cjs ASSET_SCHEME / ASSET_HOST 와 같아야 한다 */
const ASSET_SCHEME = "simulator-asset";
const ASSET_HOST = "project";

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** electron/main.cjs 가 편집기 창마다 만드는 범위 토큰 */
const ASSET_SCOPE = /^[a-f0-9]{32}$/;

export type ServerAssetRef = { id: string; version: string; thumbnail?: string | null; thumbnailRev?: string | null };

/** 이 편집기 창의 프로젝트 범위 토큰. 일렉트론 편집기 창이 아니면 null (웹 미리보기는 기본 모델) */
function assetScope(): string | null {
  if (typeof window === "undefined") return null;
  const scope = window.electronApp?.server?.assetScope;
  return typeof scope === "string" && ASSET_SCOPE.test(scope) ? scope : null;
}

/** simulator-asset://project/<scope>/<id>@<version> — 지금 창에 열린 프로젝트의 Assets 폴더만 가리킨다 */
function assetBase(ref: ServerAssetRef | null | undefined): string | undefined {
  if (!ref || !SAFE_ID.test(ref.id) || !SAFE_ID.test(ref.version)) return undefined;
  const scope = assetScope();
  if (!scope) return undefined;
  return `${ASSET_SCHEME}://${ASSET_HOST}/${scope}/${encodeURIComponent(`${ref.id}@${ref.version}`)}`;
}

/**
 * 이 프로젝트에 받은 서버 에셋 GLB 의 URL. 메인 프로세스가 암호화된 model.bin 을 메모리에서 풀어 내준다.
 * 받은 파일의 해시를 `?v=` 로 붙여, 같은 버전을 다시 받으면 GLTF 캐시를 쓰지 않는다.
 */
export function serverAssetModelUrl(ref: ServerAssetRef | null | undefined): string | undefined {
  const base = assetBase(ref);
  if (!base || !ref) return undefined;
  const sha = useServerAssetStore
    .getState()
    .cached.find((entry) => entry.id === ref.id && entry.version === ref.version)?.sha256;
  return sha ? `${base}/model.glb?v=${sha.slice(0, 12)}` : `${base}/model.glb`;
}

/** 설비 설정에 서버 에셋이 있으면 그 GLB URL (받았는지는 보지 않는다. 배치된 설비는 useServerAssetModelUrl) */
export function serverAssetModelUrlOf(settings: Partial<EquipmentSettings> | null | undefined): string | undefined {
  return serverAssetModelUrl(settings?.serverAsset);
}

/**
 * 배치된 설비용. 이 프로젝트에 받은 에셋일 때만 URL 을 주고, 아니면 undefined 라서 기본 모델로 대신 그린다.
 * 다른 프로젝트에서 받은 에셋은 이 프로젝트 목록에 없으므로 받을 때까지 기본 모델이다. 받으면 다시 그린다.
 */
export function useServerAssetModelUrl(ref: { id: string; version: string } | null | undefined): string | undefined {
  const id = ref?.id;
  const version = ref?.version;
  const loadCache = useServerAssetStore((s) => s.loadCache);
  const sha = useServerAssetStore((s) => {
    if (!id || !version) return undefined;
    const entry = s.cached.find((item) => item.id === id && item.version === version);
    if (s.unusable[`${id}@${version}`]) return undefined;
    return entry ? (entry.sha256 ?? "") : undefined;
  });

  useEffect(() => {
    if (id && version) void loadCache();
  }, [id, version, loadCache]);

  if (!id || !version || sha === undefined) return undefined;
  return serverAssetModelUrl({ id, version });
}

/**
 * 배치된 설비가 쓰는 서버 에셋을 이 프로젝트에서 쓸 수 없는지 (안 받았거나, 키가 없어 못 풀거나, 못 읽음).
 * 서버 API 가 없는 웹 미리보기는 서버 에셋을 아예 쓰지 않으므로 항상 false. 에디터는 이때 기본 모델을 대신 쓰지 않고 자리 표시만 그린다.
 */
export function useServerAssetUnavailable(ref: { id: string; version: string } | null | undefined): boolean {
  const id = ref?.id;
  const version = ref?.version;
  const loadCache = useServerAssetStore((s) => s.loadCache);
  const unavailable = useServerAssetStore((s) => {
    if (!id || !version) return false;
    if (!s.cached.some((item) => item.id === id && item.version === version)) return true;
    return Boolean(s.unusable[`${id}@${version}`]);
  });

  useEffect(() => {
    if (id && version && typeof window !== "undefined" && window.electronApp?.server) void loadCache();
  }, [id, version, loadCache]);

  if (typeof window === "undefined" || !window.electronApp?.server) return false;
  return unavailable;
}

const THUMB_FILE = /^thumbnail\.(webp|png|jpg|jpeg|gif)$/i;

/** 받은 에셋 폴더의 썸네일 URL. `?v=<thumbnailRev>` 로 브라우저 캐시를 구분한다 */
export function serverAssetThumbnailUrl(ref: ServerAssetRef | null | undefined): string | undefined {
  const base = assetBase(ref);
  if (!base || !ref) return undefined;
  const file = ref.thumbnail && THUMB_FILE.test(ref.thumbnail) ? ref.thumbnail : "thumbnail.webp";
  const url = `${base}/${file}`;
  return ref.thumbnailRev ? `${url}?v=${encodeURIComponent(ref.thumbnailRev)}` : url;
}

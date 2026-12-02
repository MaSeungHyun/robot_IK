import { useEffect } from "react";
import DownloadedAssetMenu from "@/ui/Hud/asset/DownloadedAssetMenu";
import Button from "@/components/Button";
import Icon from "@/components/Icon";
import { ASSET_RAIL_GROUPS } from "@/constants/assetPresets";
import { cn } from "@/lib/style";
import {
  serverAssetKey,
  serverAssetState,
  useServerAssetStore,
  type ServerAssetState,
} from "@/stores/useServerAssetStore";
import type { ServerAsset } from "@/types/server";

/** 서버 category(machine, conveyor ...) → Assets 패널 구역 이름 */
function categoryLabel(category: string) {
  return ASSET_RAIL_GROUPS.find((group) => group.id === category)?.label ?? category;
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "-";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/**
 * 서버에서 이 계정에 허용된 에셋 목록. 받은 파일은 지금 열린 프로젝트에만 암호화해 저장된다
 * (<프로젝트>\Assets\<에셋>@<버전>\model.bin). 다른 프로젝트에서 받은 에셋은 여기서 다시 받아야 한다.
 */
export default function ServerAssetFlyout({ className }: { className?: string }) {
  const status = useServerAssetStore((s) => s.status);
  const error = useServerAssetStore((s) => s.error);
  const errorCode = useServerAssetStore((s) => s.errorCode);
  const items = useServerAssetStore((s) => s.items);
  const cached = useServerAssetStore((s) => s.cached);
  const downloads = useServerAssetStore((s) => s.downloads);
  const refresh = useServerAssetStore((s) => s.refresh);

  useEffect(() => {
    if (useServerAssetStore.getState().status === "idle") void refresh();
  }, [refresh]);

  const downloadedCount = items.filter((item) => serverAssetState(item, cached, downloads) === "downloaded").length;

  return (
    <div role="dialog" aria-label="Download" data-keeps-shortcuts="" className={className}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">Download</h2>
        <div className="flex items-center gap-1.5">
          {status === "ready" && (
            <span className="text-[10px] text-text-secondary">
              {downloadedCount}/{items.length}개 받음
            </span>
          )}
          <button
            type="button"
            aria-label="새로고침"
            title="새로고침"
            disabled={status === "loading"}
            onClick={() => void refresh()}
            className="flex size-6 items-center justify-center rounded-md text-text-secondary outline-none transition hover:bg-white/10 hover:text-text-primary focus-visible:ring-1 focus-visible:ring-brand-primary disabled:opacity-40"
          >
            <Icon icon="RefreshCw" aria-hidden="true" className={cn("size-3.5", status === "loading" && "animate-spin")} />
          </button>
        </div>
      </div>

      {status === "loading" && items.length === 0 && (
        <p className="py-6 text-center text-xs text-text-secondary">에셋 목록을 불러오는 중...</p>
      )}

      {status === "error" && (
        <div className="rounded-md border border-warning/30 bg-warning/5 p-3">
          <p className="text-xs leading-5 text-warning">{error}</p>
          {errorCode === "unauthorized" ? (
            <p className="mt-1 text-[11px] leading-4 text-text-secondary">
              프로젝트 매니저의 File → Switch Account에서 다시 로그인해 주세요.
            </p>
          ) : (
            <Button type="button" className="mt-2 h-7 w-full text-xs" onClick={() => void refresh()}>
              다시 시도
            </Button>
          )}
        </div>
      )}

      {/* {status !== "error" && missing.length > 0 && <MissingAssetsBanner missing={missing} />} */}

      {/* {status === "ready" && items.length > 0 && (
        <p className="mb-2 text-[11px] leading-4 text-text-secondary">
          받은 에셋은 이 프로젝트에만 저장되고 Assets 패널의 종류별 구역에 추가됩니다.
        </p>
      )} */}

      {status === "ready" && items.length === 0 && (
        <p className="py-6 text-center text-xs text-text-secondary">이 계정에서 쓸 수 있는 에셋이 없습니다.</p>
      )}

      {items.length > 0 && status !== "error" && (
        <div className="grid grid-cols-2 gap-2">
          {items.map((item) => (
            <ServerAssetCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

function ServerAssetCard({ item }: { item: ServerAsset }) {
  const key = serverAssetKey(item.id, item.version, item.thumbnailRev);
  const thumbnail = useServerAssetStore((s) => s.thumbnails[key]);
  const cached = useServerAssetStore((s) => s.cached);
  const downloads = useServerAssetStore((s) => s.downloads);
  const progress = useServerAssetStore((s) => s.downloads[item.id]);
  const downloadError = useServerAssetStore((s) => s.downloadErrors[item.id]);
  const loadThumbnail = useServerAssetStore((s) => s.loadThumbnail);
  const download = useServerAssetStore((s) => s.download);
  const state = serverAssetState(item, cached, downloads);

  useEffect(() => {
    loadThumbnail(item.id, item.version, item.thumbnailRev);
  }, [item.id, item.version, item.thumbnailRev, loadThumbnail]);

  const percent = progress && progress.total > 0 ? Math.min(100, Math.round((progress.received / progress.total) * 100)) : null;
  const local = cached.filter((entry) => entry.id === item.id);

  return (
    <DownloadedAssetMenu assets={local}>
    <div
      title={item.name}
      className="flex flex-col gap-1.5 overflow-hidden rounded-md border border-white/10 bg-white/5 p-1.5 text-left"
    >
      <span className="flex aspect-4/3 w-full items-center justify-center overflow-hidden rounded-sm bg-[radial-gradient(ellipse_at_50%_80%,rgba(0,120,200,0.3),transparent_75%)]">
        {thumbnail ? (
          <img src={thumbnail} alt="" draggable={false} className="h-full w-full object-contain" />
        ) : (
          <Icon icon="Box" aria-hidden="true" className="size-8 text-text-secondary" />
        )}
      </span>
      <span className="truncate text-xs font-medium text-text-primary">{item.name}</span>
      <span className="truncate text-[10px] leading-4 text-text-secondary">
        {[categoryLabel(item.category), `v${item.version}`, formatBytes(item.sizeBytes)].filter(Boolean).join(" · ")}
      </span>
      <AssetAction state={state} percent={percent} onDownload={() => void download(item.id)} />
      {downloadError && state !== "downloading" && (
        <span role="alert" className="line-clamp-2 text-[10px] leading-4 text-warning">
          {downloadError}
        </span>
      )}
    </div>
    </DownloadedAssetMenu>
  );
}

function AssetAction({
  state,
  percent,
  onDownload,
}: {
  state: ServerAssetState;
  percent: number | null;
  onDownload: () => void;
}) {
  if (state === "downloading") {
    return (
      <div className="flex h-7 flex-col justify-center gap-1" aria-live="polite">
        <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className={cn("h-full rounded-full bg-brand-primary transition-[width]", percent === null && "w-1/3 animate-pulse")}
            style={percent === null ? undefined : { width: `${percent}%` }}
          />
        </div>
        <span className="text-[10px] text-text-secondary">{percent === null ? "받는 중..." : `받는 중 ${percent}%`}</span>
      </div>
    );
  }

  if (state === "downloaded") {
    return (
      <span className="flex h-7 items-center justify-center gap-1 rounded-md bg-white/5 text-[11px] font-medium text-safe">
        <Icon icon="Check" aria-hidden="true" className="size-3.5" />
        Assets에 추가됨
      </span>
    );
  }

  return (
    <Button type="button" fill={state === "none"} onClick={onDownload} className="h-7 w-full px-2 text-[11px]">
      <Icon icon={state === "update" ? "RefreshCw" : "Download"} aria-hidden="true" className="size-3.5" />
      {state === "update" ? "업데이트" : "다운로드"}
    </Button>
  );
}
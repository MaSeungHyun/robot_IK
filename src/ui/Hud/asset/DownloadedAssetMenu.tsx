import { useState, type ReactNode } from "react";
import { ContextMenu } from "radix-ui";
import ConfirmDialog from "@/components/ConfirmDialog";
import { placedServerAssetObjectIds, removePlacedObjects } from "@/domain/server/serverAssetUsage";
import { cn } from "@/lib/style";
import { useSceneStore } from "@/stores/useSceneStore";
import { useServerAssetStore } from "@/stores/useServerAssetStore";

export type DeletableServerAsset = { id: string; version: string; name: string };

/**
 * 받은 서버 에셋 카드의 우클릭 메뉴. "삭제" 후 확인하면 이 프로젝트의 Assets/<id>@<version> 만 지운다.
 * 장면에 이 에셋(어느 버전이든)을 쓰는 설비가 있으면 먼저 '사용 중인 에셋'으로 묻고,
 * 삭제하면 그 설비도 편집기의 보통 삭제 경로(되돌리기 가능)로 장면에서 지운다.
 */
export default function DownloadedAssetMenu({
  assets,
  children,
}: {
  assets: readonly DeletableServerAsset[];
  children: ReactNode;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = useServerAssetStore((s) => s.remove);
  // 열 때마다 새로 센다 (이 프로젝트 장면에서 이 에셋을 쓰는 설비 수)
  const placed = useSceneStore((s) =>
    s.objects.filter((object) => assets.some((asset) => s.settings[object.id]?.serverAsset?.id === asset.id)).length,
  );

  if (assets.length === 0) return children;

  const inUse = placed > 0;
  const description = inUse
    ? `이 에셋은 장면에서 ${placed}개 사용 중입니다.\n 삭제하면 장면에서도 함께 지워집니다. 삭제할까요?`
    : `이 에셋을 프로젝트에서 삭제할까요?\n프로젝트 폴더에서 받은 파일이 삭제됩니다.\n 다시 쓰려면 Download에서 받아야 합니다.`;

  const onConfirm = () => {
    void (async () => {
      setBusy(true);
      setError(null);
      try {
        const used = new Set(assets.map((asset) => asset.id));
        if (placedServerAssetObjectIds((ref) => used.has(ref.id)).length > 0 && !useSceneStore.getState().editing) {
          throw new Error("시뮬레이션을 멈춘 뒤 삭제해 주세요.");
        }
        for (const asset of assets) await remove(asset.id, asset.version);
        // 파일을 지운 뒤 이 에셋을 쓰던 설비를 장면에서도 지운다 (되돌리기 가능, 프로젝트 저장 필요로 표시)
        removePlacedObjects(placedServerAssetObjectIds((ref) => used.has(ref.id)));
        setConfirming(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "에셋을 삭제하지 못했습니다.");
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <>
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content
            className={cn(
              "z-[600] min-w-40 overflow-hidden rounded-[3px] border border-white/10 bg-bg-primary py-1 shadow-lg outline-none",
            )}
          >
            <ContextMenu.Item
              disabled={busy}
              onSelect={() => {
                setError(null);
                setConfirming(true);
              }}
              className={cn(
                "flex cursor-pointer items-center px-2.5 py-1.5 text-left text-xs text-fault outline-none select-none",
                "data-[highlighted]:bg-white/10",
                "data-[disabled]:cursor-default data-[disabled]:opacity-40",
              )}
            >
              삭제
            </ContextMenu.Item>
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => {
          if (busy) return;
          setConfirming(open);
          if (!open) setError(null);
        }}
        title={inUse ? "사용 중인 에셋" : "에셋을 삭제할까요?"}
        description={
          error ? (
            <>
              {description}
              {"\n"}
              <span className="text-warning">{error}</span>
            </>
          ) : (
            description
          )
        }
        confirmLabel="삭제"
        danger
        confirmDisabled={busy}
        closeOnConfirm={false}
        onConfirm={onConfirm}
      />
    </>
  );
}

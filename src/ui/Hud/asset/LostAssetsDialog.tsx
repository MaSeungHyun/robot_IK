import ConfirmDialog from "@/components/ConfirmDialog";
import { placedServerAssetObjectIds, removePlacedObjects } from "@/domain/server/serverAssetUsage";
import { useAssetPrepareStore } from "@/stores/useAssetPrepareStore";
import { useLostAssetsStore } from "@/stores/useLostAssetsStore";
import { useProjectStore } from "@/stores/useProjectStore";

/**
 * 프로젝트를 열고 에셋 준비(스플래시)가 끝났는데도 쓸 수 없는 서버 에셋(오프라인·서버 거절·복호화 실패·없음)이 장면에 있으면
 * 프로젝트를 열 때 한 번 묻는다. '장면에서 제외'는 메모리의 장면에서만 지우고(저장 전에는 프로젝트 파일 그대로, 되돌리기 가능),
 * '남겨두기'는 설비를 자리 표시 상자로 두어 나중에 에셋을 받으면 되살아나게 한다.
 */
export default function LostAssetsDialog() {
  const lost = useLostAssetsStore((state) => state.lost);
  const dismiss = useLostAssetsStore((state) => state.dismiss);
  const preparing = useAssetPrepareStore((state) => state.preparing);
  const opened = useProjectStore((state) => state.current !== null);
  const open = lost.length > 0 && !preparing && opened;

  const exclude = () => {
    const keys = new Set(lost.map((asset) => `${asset.id}@${asset.version}`));
    const ids = placedServerAssetObjectIds((ref) => keys.has(`${ref.id}@${ref.version}`));
    removePlacedObjects(ids);
    dismiss();
  };

  const total = lost.reduce((sum, asset) => sum + asset.count, 0);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        // Esc·바깥 닫기·'남겨두기' 모두 남겨두기
        if (!next) dismiss();
      }}
      title="유실된 에셋"
      description={
        <>
          {`이 프로젝트가 쓰는 에셋 ${lost.length}개를 불러오지 못했습니다. 장면에서 ${total}개 설비가 사용 중입니다.`}
          <span className="mt-2 block max-h-40 overflow-y-auto">
            {lost.map((asset) => (
              <span key={`${asset.id}@${asset.version}`} className="block truncate text-text-primary">
                {asset.name === asset.id ? asset.id : `${asset.name} (${asset.id})`} · {asset.count}개
              </span>
            ))}
          </span>
          <span className="mt-2 block">
            {"'장면에서 제외'를 고르면 이 설비를 장면에서 지웁니다(저장하기 전에는 프로젝트 파일이 바뀌지 않습니다). '남겨두기'를 고르면 자리 표시 상자로 남겨 두고, Download에서 에셋을 받으면 다시 보입니다."}
          </span>
        </>
      }
      confirmLabel="장면에서 제외"
      cancelLabel="남겨두기"
      danger
      onConfirm={exclude}
    />
  );
}

import { useProjectStore } from "@/stores/useProjectStore";
import { useSceneStore } from "@/stores/useSceneStore";

/** 장면에 배치된 설비 중 `match` 에 맞는 서버 에셋을 쓰는 설비 id */
export function placedServerAssetObjectIds(match: (ref: { id: string; version: string }) => boolean): string[] {
  const { objects, settings } = useSceneStore.getState();
  return objects
    .filter((object) => {
      const ref = settings[object.id]?.serverAsset;
      return Boolean(ref) && match(ref as { id: string; version: string });
    })
    .map((object) => object.id);
}

/** 같은 에셋 id(어느 버전이든)를 쓰는 설비 id */
export function placedObjectIdsOfAsset(assetId: string): string[] {
  return placedServerAssetObjectIds((ref) => ref.id === assetId);
}

/**
 * 설비를 편집기의 보통 삭제 경로(removeMany: 되돌리기 기록·연결·선택 정리)로 지우고 프로젝트를 저장 필요로 표시한다.
 * 시뮬레이션 중에는 지울 수 없어 false.
 */
export function removePlacedObjects(ids: readonly string[]): boolean {
  if (ids.length === 0) return true;
  const scene = useSceneStore.getState();
  if (!scene.editing) return false;
  scene.removeMany([...ids]);
  useProjectStore.getState().setDirty(true);
  return true;
}

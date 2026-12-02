import { isServerApiAvailable, serverClient } from "@/domain/server/serverClient";
import { useAssetPrepareStore } from "@/stores/useAssetPrepareStore";
import { useLostAssetsStore, type LostAsset } from "@/stores/useLostAssetsStore";
import { useServerAssetStore } from "@/stores/useServerAssetStore";
import type { SceneTemplate } from "@/types/sceneTemplate";

/** 장면에 배치된 서버 에셋 `${id}@${version}` → 쓰는 설비 수 */
function sceneServerAssetCounts(scene: SceneTemplate): Map<string, { id: string; version: string; count: number }> {
  const refs = new Map<string, { id: string; version: string; count: number }>();
  for (const entry of scene.equipment) {
    const ref = entry.settings?.serverAsset;
    if (!ref?.id || !ref.version) continue;
    const key = `${ref.id}@${ref.version}`;
    const found = refs.get(key);
    if (found) found.count += 1;
    else refs.set(key, { id: ref.id, version: ref.version, count: 1 });
  }
  return refs;
}

/** 장면에 배치된 서버 에셋 { id, version } (중복 없음) */
export function sceneServerAssetRefs(scene: SceneTemplate): { id: string; version: string }[] {
  return [...sceneServerAssetCounts(scene).values()].map(({ id, version }) => ({ id, version }));
}

/**
 * 프로젝트를 열 때(스플래시 단계, 장면을 올리기 전에) 이 프로젝트가 쓰는 서버 에셋을 확인하고
 * 이 프로젝트 Assets 에 없거나 바뀌거나 풀 수 없는 것을 서버에서 받는다. 진행은 스플래시 문구로 간다.
 * 오프라인·로그인 없음·서버 거절이면 멈추지 않고 돌아간다. 끝나서도 쓸 수 없는 에셋은 '유실된 에셋' 대화상자로
 * 사용자가 장면에서 제외할지 남겨둘지 고른다. 끝나면 받은 에셋 목록을 다시 읽어 첫 프레임부터 받은 모델이 그려진다.
 * 예외를 던지지 않는다.
 */
export async function prepareProjectAssets(scene: SceneTemplate): Promise<void> {
  if (!isServerApiAvailable()) return;
  const prepare = useAssetPrepareStore.getState();
  prepare.begin();
  const unsubscribe = serverClient.onPrepareProgress((progress) => useAssetPrepareStore.getState().progress(progress));
  const assets = useServerAssetStore.getState();
  const names = new Map<string, string>();
  try {
    const result = await serverClient.prepare(sceneServerAssetRefs(scene));
    assets.markUnusable(result.failed.map((entry) => `${entry.id}@${entry.version}`));
    for (const entry of result.failed) if (entry.name) names.set(entry.id, entry.name);
  } catch (error) {
    // 로그인 없음·서버 오류: 받은 에셋 목록만 읽고 계속한다
    console.warn("Could not prepare the project's server assets:", error instanceof Error ? error.message : error);
  } finally {
    unsubscribe();
  }
  await assets.reloadCache();

  // 받은 목록을 다시 읽은 뒤에도 쓸 수 없는 에셋 중 장면에 배치된 것
  const { cached, unusable } = useServerAssetStore.getState();
  const lost: LostAsset[] = [];
  for (const [key, ref] of sceneServerAssetCounts(scene)) {
    const entry = cached.find((item) => item.id === ref.id && item.version === ref.version);
    if (entry && !unusable[key]) continue;
    lost.push({ ...ref, name: names.get(ref.id) ?? entry?.name ?? ref.id });
  }
  useLostAssetsStore.getState().offer(lost.sort((a, b) => a.name.localeCompare(b.name)));
}

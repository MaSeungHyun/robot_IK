import { useEffect, useMemo } from "react";
import { isServerApiAvailable } from "@/domain/server/serverClient";
import { useSceneStore } from "@/stores/useSceneStore";
import { useServerAssetStore } from "@/stores/useServerAssetStore";
import type { EquipmentSettings } from "@/types/layout";

/** missing: 이 프로젝트에 받지 않았다, outdated: 받았지만 서버(또는 저장된 manifest)의 파일과 다르다 */
export type MissingServerAsset = { id: string; version: string; reason: "missing" | "outdated" };

/** 장면에 배치된 서버 에셋 "id@version" 목록을 하나의 문자열로 (선택자가 매번 같은 값을 돌려주도록) */
function sceneAssetKey(settings: Record<string, EquipmentSettings>) {
  const keys = new Set<string>();
  for (const entry of Object.values(settings)) {
    const ref = entry?.serverAsset;
    if (ref?.id && ref.version) keys.add(`${ref.id}@${ref.version}`);
  }
  return [...keys].sort().join("|");
}

/**
 * 이 프로젝트가 쓰는 서버 에셋(저장된 manifest.assets + 지금 장면에 배치된 것) 중
 * 프로젝트 Assets 폴더에 없거나 해시가 다른 것. 프로젝트를 연 편집기 창이 아니면 빈 목록.
 */
export function useMissingProjectAssets(): MissingServerAsset[] {
  const sceneKey = useSceneStore((s) => sceneAssetKey(s.settings));
  const required = useServerAssetStore((s) => s.required);
  const cached = useServerAssetStore((s) => s.cached);
  const items = useServerAssetStore((s) => s.items);
  const projectId = useServerAssetStore((s) => s.projectId);
  const cacheLoaded = useServerAssetStore((s) => s.cacheLoaded);
  const unusable = useServerAssetStore((s) => s.unusable);
  const loadCache = useServerAssetStore((s) => s.loadCache);

  useEffect(() => {
    if (isServerApiAvailable()) void loadCache();
  }, [loadCache]);

  return useMemo(() => {
    if (!projectId || !cacheLoaded) return [];
    const refs = new Map<string, { id: string; version: string; sha256?: string }>();
    for (const ref of required) refs.set(`${ref.id}@${ref.version}`, ref);
    for (const key of sceneKey ? sceneKey.split("|") : []) {
      if (refs.has(key)) continue;
      const at = key.lastIndexOf("@");
      refs.set(key, { id: key.slice(0, at), version: key.slice(at + 1) });
    }

    const result: MissingServerAsset[] = [];
    for (const ref of refs.values()) {
      const entry = cached.find((item) => item.id === ref.id && item.version === ref.version);
      if (!entry) {
        result.push({ id: ref.id, version: ref.version, reason: "missing" });
        continue;
      }
      // 받은 파일이 있어도 키를 못 받아 풀 수 없으면 다시 받아야 한다
      if (unusable[`${ref.id}@${ref.version}`]) {
        result.push({ id: ref.id, version: ref.version, reason: "outdated" });
        continue;
      }
      const server = items.find((item) => item.id === ref.id && item.version === ref.version);
      const expected = server?.fileRev ?? ref.sha256 ?? null;
      if (expected && entry.sha256 && entry.sha256 !== expected) {
        result.push({ id: ref.id, version: ref.version, reason: "outdated" });
      }
    }
    return result.sort((a, b) => a.id.localeCompare(b.id));
  }, [projectId, cacheLoaded, required, sceneKey, cached, items, unusable]);
}

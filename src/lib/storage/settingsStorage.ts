import type { StateStorage } from "zustand/middleware";
import { readCookie, removeCookie } from "@/lib/storage/cookieStorage";

/** localStorage 쓰기 지연 (ms). 연속 변경을 묶는다. 창이 닫히기 직전에는 즉시 기록한다 */
const WRITE_DELAY_MS = 300;

/** 이전 버전이 쓰던 쿠키 이름. 첫 읽기에서 한 번 옮겨 오고 지운다 */
const LEGACY_COOKIE = "sf_settings";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // 저장소 접근이 막힌 환경 (사생활 보호 모드 등): 기본값으로만 동작한다
    return null;
  }
}

/**
 * zustand persist 용 동기 저장소. localStorage 에 저장하고 (웹 · Electron userData 모두 유지),
 * 값이 없으면 옛 쿠키 값을 한 번 가져온다. 읽기가 동기라 첫 렌더 전에 설정이 적용된다.
 */
export function createSettingsStorage(legacyCookie = LEGACY_COOKIE): StateStorage {
  const pending = new Map<string, string>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    const target = storage();
    for (const [name, value] of pending) {
      try {
        target?.setItem(name, value);
      } catch (error) {
        console.warn(`[settings] ${name} 저장 실패`, error);
      }
    }
    pending.clear();
  };

  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
  }

  return {
    getItem: (name) => {
      const queued = pending.get(name);
      if (queued !== undefined) return queued;
      const stored = storage()?.getItem(name) ?? null;
      if (stored !== null) return stored;
      // 쿠키 → localStorage 이전 (같은 JSON 형식)
      const legacy = readCookie(legacyCookie);
      if (legacy !== null) {
        try {
          storage()?.setItem(name, legacy);
          removeCookie(legacyCookie);
        } catch {
          // 이전 실패는 무시: 다음 변경 때 새 키로 저장된다
        }
      }
      return legacy;
    },
    setItem: (name, value) => {
      pending.set(name, value);
      clearTimeout(timer);
      timer = setTimeout(flush, WRITE_DELAY_MS);
    },
    removeItem: (name) => {
      pending.delete(name);
      try {
        storage()?.removeItem(name);
      } catch {
        // 삭제 실패는 무시
      }
    },
  };
}

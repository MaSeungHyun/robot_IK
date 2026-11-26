import { useEffect } from "react";

/** 정리 예약 후 이 시간(ms) 안에 같은 리소스가 다시 마운트되면 폐기를 취소한다 (StrictMode 재실행·Suspense 재표시 대응). */
const DEFERRED_DISPOSE_MS = 1000;

const pendingDisposals = new Map<{ dispose(): void }, ReturnType<typeof setTimeout>>();

/**
 * Disposes `resource` only on a real unmount. React's simulated unmount (StrictMode, Suspense re-show) runs the
 * cleanup and immediately re-runs the effect on the same instance; an immediate dispose() there would free GPU
 * buffers that the next frame still draws (WebGPU: "Buffer used in submit while destroyed" every frame).
 */
export function useDeferredDispose(resource: { dispose(): void } | null | undefined) {
  useEffect(() => {
    if (!resource) return;
    const pending = pendingDisposals.get(resource);
    if (pending !== undefined) {
      clearTimeout(pending);
      pendingDisposals.delete(resource);
    }
    return () => {
      pendingDisposals.set(resource, setTimeout(() => {
        pendingDisposals.delete(resource);
        resource.dispose();
      }, DEFERRED_DISPOSE_MS));
    };
  }, [resource]);
}
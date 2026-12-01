import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

const OVERLAY_GAP_PX = 12;
/** 편집 모드 에셋 레일(w-12)을 피하기 위한 왼쪽 여백 */
const EDIT_RAIL_LEFT_PX = 56;

function measureChrome(root: HTMLElement, editing: boolean) {
  const rootBox = root.getBoundingClientRect();
  let top = 0;
  for (const el of document.querySelectorAll(
    "header.electron-window-header, header[aria-label='애플리케이션 헤더'], header[aria-label='편집 도구 모음'], [aria-label='편집·실행 도구 모음']",
  )) {
    const box = el.getBoundingClientRect();
    top = Math.max(top, box.bottom - rootBox.top);
  }
  top = Math.max(0, Math.round(top)) + OVERLAY_GAP_PX;

  let left = editing ? EDIT_RAIL_LEFT_PX : OVERLAY_GAP_PX;
  const line = document.querySelector("[aria-label$='생산 라인 개요']");
  if (line) {
    const box = line.getBoundingClientRect();
    left = Math.max(left, Math.round(box.right - rootBox.left) + OVERLAY_GAP_PX);
  }

  return { top, left };
}

/** 타이틀바·도구 모음 아래, 왼쪽 뷰포트 HUD를 피해 오버레이 위치를 잡는다. */
export function useViewportOverlayAnchor(enabled: boolean, editing: boolean): {
  ref: RefObject<HTMLDivElement | null>;
  style: CSSProperties;
} {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 48, left: editing ? EDIT_RAIL_LEFT_PX : OVERLAY_GAP_PX });

  useEffect(() => {
    if (!enabled) return;
    const root = ref.current?.parentElement;
    if (!root) return;

    const update = () => {
      const next = measureChrome(root, editing);
      setPos((current) => (current.top === next.top && current.left === next.left ? current : next));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(root);
    window.addEventListener("resize", update);
    const timer = window.setInterval(update, 500);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.clearInterval(timer);
    };
  }, [enabled, editing]);

  return { ref, style: { top: pos.top, left: pos.left } };
}

import { useEffect } from "react";
import { isModShortcut, isShortcutUiBlocked, isTypingInField } from "@/lib/keyboard";
import { useProjectStore } from "@/stores/useProjectStore";

/** 프로젝트가 열려 있으면 Ctrl/Cmd+S 로 장면 파일을 저장한다. event.code 를 쓴다. */
export function useProjectShortcuts() {
  const enabled = useProjectStore((state) => !!state.current && !state.browsing && state.available);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (!isModShortcut(event, "KeyS") || event.shiftKey || event.altKey) return;
      if (isTypingInField(event.target) || isShortcutUiBlocked(event) || event.defaultPrevented) return;
      event.preventDefault();
      void useProjectStore.getState().saveProject();
    };
    const offMenu = window.electronApp?.onMenuSave?.(() => {
      if (!useProjectStore.getState().current || useProjectStore.getState().browsing) return;
      void useProjectStore.getState().saveProject();
    });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      offMenu?.();
    };
  }, [enabled]);
}

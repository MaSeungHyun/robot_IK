import { useEffect } from "react";
import { useProjectStore } from "@/stores/useProjectStore";

export const APP_WINDOW_TITLE = "Factory Simulator";

/** 타이틀바·네이티브 제목에 붙는 저장되지 않음 표시. */
export const UNSAVED_STATUS_LABEL = "저장 안 됨";

/** 에디터에서 프로젝트 이름 옆에 쓰는 제목. 예: 'MyProject - 저장 안 됨'. */
export function editorProjectTitle(name: string, dirty: boolean) {
  return dirty ? `${name} - ${UNSAVED_STATUS_LABEL}` : name;
}

/** 네이티브 창 제목과 document.title 을 같은 규칙으로 맞춘다. */
export function setNativeWindowTitle(title: string) {
  const next = title.trim() || APP_WINDOW_TITLE;
  if (typeof document !== "undefined") document.title = next;
  const api = window.electronApp?.setWindowTitle;
  if (api) void api(next).catch((error: unknown) => {
    console.error("Failed to set the window title:", error);
  });
}

/** 프로젝트 매니저에서는 앱 이름만, 에디터에서는 '<프로젝트> - Factory Simulator'. 미저장이면 '저장 안 됨'을 붙인다. */
export function useNativeWindowTitle() {
  const available = useProjectStore((state) => state.available);
  const browsing = useProjectStore((state) => state.browsing);
  const name = useProjectStore((state) => state.current?.name);
  const dirty = useProjectStore((state) => state.dirty);

  useEffect(() => {
    if (available && !browsing && name) {
      setNativeWindowTitle(`${editorProjectTitle(name, dirty)} - ${APP_WINDOW_TITLE}`);
      return;
    }
    setNativeWindowTitle(APP_WINDOW_TITLE);
  }, [available, browsing, name, dirty]);
}

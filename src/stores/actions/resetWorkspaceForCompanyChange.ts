import { useAutoLayoutStore } from "@/stores/useAutoLayoutStore";
import { useFloorDrawingStore } from "@/stores/useFloorDrawingStore";
import { useHudStore } from "@/stores/useHudStore";
import { useLinkModeStore } from "@/stores/useLinkModeStore";
import { useSceneStore } from "@/stores/useSceneStore";

/** 회사 선택·전환 시 씬을 비우고 편집·배치·링크 모드를 해제한다. */
export function resetWorkspaceForCompanyChange() {
  useSceneStore.getState().clear();
  useSceneStore.setState({
    selection: [],
    inspected: null,
    pending: null,
    pendingPreset: null,
    selected: null,
  });
  useLinkModeStore.getState().setActive(false);
  useHudStore.getState().setAssetFlyout(null);
  useFloorDrawingStore.getState().setDrawing(null);
  useAutoLayoutStore.getState().setOpen(false);
}

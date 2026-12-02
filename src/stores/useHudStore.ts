import { create } from "zustand";
import { useSceneStore } from "@/stores/useSceneStore";

import type { InspectorTab, ObjectPropertiesTab, WorkspaceMode } from "@/types/hud";

interface HudState {
  inspectorTab: InspectorTab | null;
  /** Last selected Blender-style object properties tab (settings / modifier / link). */
  objectPropertiesTab: ObjectPropertiesTab;
  setObjectPropertiesTab: (tab: ObjectPropertiesTab) => void;
  selectWorkspaceMode: (mode: WorkspaceMode) => void;
  /** Open asset-rail flyout (rail group or "templates"); kept in the store so placement, selection, undo/redo
   *  and HUD remounts never close it. */
  /** 에셋 레일 플라이아웃: 템플릿 · Assets(종류별 구역 한 패널) · Download(서버 카탈로그) */
  assetFlyout: "templates" | "assets" | "library" | null;
  setAssetFlyout: (id: "templates" | "assets" | "library" | null) => void;
  toggleInspectorTab: (tab: InspectorTab) => void;
  selectInspectorTab: (tab: InspectorTab) => void;
}

export const useHudStore = create<HudState>((set) => ({
  inspectorTab: "equipments",
  objectPropertiesTab: "settings",
  setObjectPropertiesTab: (objectPropertiesTab) => set({ objectPropertiesTab }),
  assetFlyout: null,
  setAssetFlyout: (assetFlyout) => set({ assetFlyout }),
  selectWorkspaceMode: (mode) => {
    const scene = useSceneStore.getState();
    const currentMode = scene.editing ? "edit" : "play";
    if (mode === currentMode) {
      scene.setPending(null);
      return;
    }
    if (mode === "edit") {
      scene.edit();
    } else {
      scene.complete();
      if (useSceneStore.getState().editing) return;
    }
    scene.setPending(null);
    set({ inspectorTab: "equipments" });
  },
  toggleInspectorTab: (tab) => set((state) => ({
    inspectorTab: state.inspectorTab === tab ? null : tab,
  })),
  selectInspectorTab: (tab) => set({ inspectorTab: tab }),
}));

import type { AppMenubarMenu } from "@/components/Menubar";
import { isElectron } from "@/lib/isElectron";
import { isMacAppWindow } from "@/lib/appWindow";
import { useDashboardStore } from "@/stores/useDashboardStore";
import { useHudStore } from "@/stores/useHudStore";
import { useAutoLayoutStore } from "@/stores/useAutoLayoutStore";
import { useModalTransformStore } from "@/stores/useModalTransformStore";
import { selectedIds, useSceneStore } from "@/stores/useSceneStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { useWalkModeStore } from "@/stores/useWalkModeStore";

export const isMac = isElectron() && isMacAppWindow();
export const menuMod = isMac ? "⌘" : "Ctrl+";

export type HelpKind = "shortcuts" | "about" | null;

export type MenuState = {
  browsing: boolean;
  busy: boolean;
  hasProject: boolean;
  editing: boolean;
  selected: boolean;
  pending: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasClipboard: boolean;
  minimap: boolean;
  perfOverlay: boolean;
  webgpu: boolean;
  walk: boolean;
  autoLayoutOpen: boolean;
  dashboardOpen: boolean;
};

export function switchCompany() {
  useProjectStore.getState().requestLeave("switchCompany");
}

/** 프로젝트 매니저에서 동작하는 File / Help 항목만 남긴다. */
export function managerMenus(state: MenuState, onAbout: () => void, onShortcuts: () => void): AppMenubarMenu[] {
  return [
    {
      label: "File",
      items: [
        { label: "New Project", disabled: state.busy, onSelect: () => useProjectStore.getState().openCreateDialog() },
        { type: "separator" },
        { label: "Open", disabled: state.busy, onSelect: () => useProjectStore.getState().requestLeave("open") },
        { label: "Recent Projects", disabled: state.busy, onSelect: () => useProjectStore.getState().requestLeave("open") },
        { type: "separator" },
        { label: "Switch Account", onSelect: switchCompany },
        { type: "separator" },
        { label: "Quit", onSelect: () => useProjectStore.getState().requestLeave("quit") },
      ],
    },
    {
      label: "Help",
      items: [
        { label: "단축키", onSelect: onShortcuts },
        { label: "버전 정보", onSelect: onAbout },
      ],
    },
  ];
}

/** 에디터 File / Edit / View / Help. 동작하는 항목만 노출한다. */
export function editorMenus(state: MenuState, onAbout: () => void, onShortcuts: () => void): AppMenubarMenu[] {
  const viewItems: AppMenubarMenu["items"] = [
    {
      type: "checkbox",
      label: "미니맵",
      checked: () => useViewportSettingsStore.getState().minimap,
      onSelect: () => useViewportSettingsStore.getState().toggleMinimap(),
    },
  ];
  if (import.meta.env.DEV) {
    viewItems.push({
      type: "checkbox",
      label: "성능 오버레이",
      shortcut: "Shift+P",
      checked: () => useViewportSettingsStore.getState().perfOverlay,
      onSelect: () => useViewportSettingsStore.getState().togglePerfOverlay(),
    });
  }
  viewItems.push(
    {
      type: "checkbox",
      label: "WebGPU 렌더러",
      checked: () => useViewportSettingsStore.getState().webgpu,
      onSelect: () => useViewportSettingsStore.getState().setWebGPU(!useViewportSettingsStore.getState().webgpu),
    },
    { type: "separator" },
    {
      type: "checkbox",
      label: "워크 모드",
      shortcut: state.walk ? "Esc" : undefined,
      disabled: state.editing,
      checked: () => useWalkModeStore.getState().active,
      onSelect: () => useWalkModeStore.getState().toggle(),
    },
    {
      type: "checkbox",
      label: "자동 설계",
      disabled: !state.editing,
      checked: () => useAutoLayoutStore.getState().open,
      onSelect: () => useAutoLayoutStore.getState().setOpen(!useAutoLayoutStore.getState().open),
    },
    { type: "separator" },
    {
      type: "checkbox",
      label: "설비 목록",
      disabled: state.editing,
      checked: () => useHudStore.getState().inspectorTab === "equipments",
      onSelect: () => useHudStore.getState().toggleInspectorTab("equipments"),
    },
    {
      type: "checkbox",
      label: "상세 정보",
      disabled: state.editing,
      checked: () => useHudStore.getState().inspectorTab === "details",
      onSelect: () => useHudStore.getState().toggleInspectorTab("details"),
    },
    {
      type: "checkbox",
      label: "대시보드",
      disabled: state.editing,
      checked: () => useDashboardStore.getState().open,
      onSelect: () => useDashboardStore.getState().setOpen(!useDashboardStore.getState().open),
    },
  );

  return [
    {
      label: "File",
      items: [
        { label: "새 프로젝트", disabled: state.busy, onSelect: () => useProjectStore.getState().openCreateDialog() },
        { type: "separator" },
        { label: "폴더 열기", disabled: state.busy || !state.hasProject, onSelect: () => void useProjectStore.getState().revealProject() },
        { type: "separator" },
        { label: "저장", shortcut: `${menuMod}S`, disabled: state.busy || !state.hasProject, onSelect: () => void useProjectStore.getState().saveProject() },
        // { label: "JSON으로 내보내기", onSelect: () => downloadSceneTemplate() },
        { type: "separator" },
        { label: "프로젝트 닫기", disabled: !state.hasProject, onSelect: () => useProjectStore.getState().closeToBrowser() },
        // { label: "종료", onSelect: () => useProjectStore.getState().requestLeave("quit") },
      ],
    },
    {
      label: "Edit",
      items: [
        { label: "실행 취소", shortcut: `${menuMod}Z`, disabled: !state.canUndo, onSelect: () => useSceneStore.getState().undo() },
        { label: "다시 실행", shortcut: isMac ? "⇧⌘Z" : "Ctrl+Y", disabled: !state.canRedo, onSelect: () => useSceneStore.getState().redo() },
        { type: "separator" },
        {
          label: "복사",
          shortcut: `${menuMod}C`,
          disabled: !state.editing || !state.selected,
          onSelect: () => {
            const scene = useSceneStore.getState();
            const object = scene.selected ? scene.objects.find((entry) => entry.id === scene.selected) : undefined;
            if (!object) return;
            useModalTransformStore.getState().copy({ object, settings: scene.settings[object.id] });
          },
        },
        { label: "붙여넣기", shortcut: `${menuMod}V`, disabled: !state.editing || !state.hasClipboard || state.pending, onSelect: () => pasteClipboard() },
        {
          label: "복제",
          shortcut: `${menuMod}D`,
          disabled: !state.editing || !state.selected || state.pending,
          onSelect: () => {
            const scene = useSceneStore.getState();
            const object = scene.selected ? scene.objects.find((entry) => entry.id === scene.selected) : undefined;
            if (!object) return;
            pasteSource({ object, settings: scene.settings[object.id] });
          },
        },
        {
          label: "삭제",
          shortcut: "Del",
          disabled: !state.editing || !state.selected,
          onSelect: () => {
            const scene = useSceneStore.getState();
            if (!scene.selected) return;
            scene.removeMany(selectedIds(scene));
          },
        },
      ],
    },
    { label: "View", items: viewItems },
    {
      label: "Help",
      items: [
        { label: "단축키", onSelect: onShortcuts },
        { label: "버전 정보", onSelect: onAbout },
      ],
    },
  ];
}

function pasteSource(source: NonNullable<ReturnType<typeof useModalTransformStore.getState>["clipboard"]>) {
  const id = useSceneStore.getState().duplicate(source.object, source.settings);
  if (!id) return;
  const object = useSceneStore.getState().objects.find((entry) => entry.id === id);
  if (!object) return;
  useModalTransformStore.getState().begin({
    mode: "move",
    id,
    origin: { x: object.x, z: object.z, yaw: object.yaw },
    created: true,
  });
}

export function pasteClipboard() {
  const clipboard = useModalTransformStore.getState().clipboard;
  if (clipboard) pasteSource(clipboard);
}

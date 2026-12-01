import { useState } from "react";
import Menubar from "@/components/Menubar";
import { useDashboardStore } from "@/stores/useDashboardStore";
import { useAutoLayoutStore } from "@/stores/useAutoLayoutStore";
import { useModalTransformStore } from "@/stores/useModalTransformStore";
import { useSceneStore } from "@/stores/useSceneStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { useWalkModeStore } from "@/stores/useWalkModeStore";
import AppHelpDialog from "@/ui/project/AppHelpDialog";
import { editorMenus, managerMenus, type HelpKind, type MenuState } from "@/ui/project/appMenus";

/** 타이틀바 File / Edit / View / Help. 프로젝트 매니저에서는 동작하는 항목만 남긴다. */
export default function AppMenubar() {
  const browsing = useProjectStore((state) => state.browsing);
  const busy = useProjectStore((state) => state.busy);
  const hasProject = useProjectStore((state) => !!state.current);
  const editing = useSceneStore((state) => state.editing);
  const selected = useSceneStore((state) => !!state.selected);
  const pending = useSceneStore((state) => !!state.pending);
  const canUndo = useSceneStore((state) => state.editing && state.past.length > 0);
  const canRedo = useSceneStore((state) => state.editing && state.future.length > 0);
  const hasClipboard = useModalTransformStore((state) => !!state.clipboard);
  const minimap = useViewportSettingsStore((state) => state.minimap);
  const perfOverlay = useViewportSettingsStore((state) => state.perfOverlay);
  const webgpu = useViewportSettingsStore((state) => state.webgpu);
  const walk = useWalkModeStore((state) => state.active);
  const autoLayoutOpen = useAutoLayoutStore((state) => state.open);
  const dashboardOpen = useDashboardStore((state) => state.open);
  const [help, setHelp] = useState<HelpKind>(null);

  const state: MenuState = {
    browsing,
    busy,
    hasProject,
    editing,
    selected,
    pending,
    canUndo,
    canRedo,
    hasClipboard,
    minimap,
    perfOverlay,
    webgpu,
    walk,
    autoLayoutOpen,
    dashboardOpen,
  };

  const onAbout = () => setHelp("about");
  const onShortcuts = () => setHelp("shortcuts");
  const menus = state.browsing ? managerMenus(state, onAbout, onShortcuts) : editorMenus(state, onAbout, onShortcuts);

  return (
    <>
      <Menubar menus={menus} />
      {help ? <AppHelpDialog kind={help} onClose={() => setHelp(null)} /> : null}
    </>
  );
}

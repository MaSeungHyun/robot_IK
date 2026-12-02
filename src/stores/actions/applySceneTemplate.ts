import { useHudStore } from "@/stores/useHudStore";
import { useSceneStore } from "@/stores/useSceneStore";
import { useSimulationStore } from "@/stores/useSimulationStore";
import { useTemplateLoadStore } from "@/stores/useTemplateLoadStore";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import type { SceneTemplate } from "@/types/sceneTemplate";

export function applySceneTemplate(template: SceneTemplate, run = false, options?: { lenient?: boolean }) {
  if (!useSceneStore.getState().loadTemplate(template, options)) return false;
  // 월드 설정은 프로젝트마다 다르다. 파일에 없으면 기본값으로 돌아간다.
  useViewportSettingsStore.getState().loadWorld(template.world);
  if (run && !useTemplateLoadStore.getState().active) {
    useHudStore.getState().selectWorkspaceMode("play");
    if (useSceneStore.getState().editing) return false;
    useSimulationStore.getState().setRunning(true);
  }
  return true;
}

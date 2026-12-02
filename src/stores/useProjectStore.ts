import { create } from "zustand";
import { filterCatalogTemplates } from "@/constants/companyCatalogs";
import { SCENE_TEMPLATES } from "@/constants/sceneTemplates";
import { isProjectApiAvailable, projectClient } from "@/domain/project/projectClient";
import { prepareProjectAssets } from "@/domain/server/prepareProjectAssets";
import { allowAppWindowClose, dismissAppWindowClose, openProjectEditorWindow, switchCompanyWindow } from "@/lib/appWindow";
import { isElectronEditorWindow, isElectronManagerWindow } from "@/lib/isElectron";
import { loadTemplateProgressive } from "@/stores/actions/loadTemplate";
import { buildSceneTemplate } from "@/stores/actions/exportSceneTemplate";
import { stop } from "@/stores/actions/playback";
import { useCompanyStore } from "@/stores/useCompanyStore";
import { useSceneStore } from "@/stores/useSceneStore";
import { useSimulationStore } from "@/stores/useSimulationStore";
import { captureTurntable } from "@/viewport/capture/turntableCapture";
import { renderMinimapThumbnail } from "@/viewport/minimap/minimapThumbnail";
import type { CompanyId } from "@/types/company";
import type { ProjectSummary } from "@/types/project";
import type { SceneTemplate } from "@/types/sceneTemplate";

export const BLANK_TEMPLATE_ID = "blank";

/** 저장하지 않은 채로 프로젝트를 떠나려는 동작. */
export type LeaveAction = "browse" | "create" | "open" | "switchCompany" | "quit" | "closeWindow";

export function blankSceneTemplate(name = "빈 프로젝트"): SceneTemplate {
  return { id: BLANK_TEMPLATE_ID, name, description: "장비가 없는 빈 장면입니다.", equipment: [] };
}

function templatesForCompany(companyId: CompanyId | null): SceneTemplate[] {
  if (!companyId) return [...SCENE_TEMPLATES];
  const catalog = useCompanyStore.getState().catalog;
  return catalog ? filterCatalogTemplates(catalog) : [...SCENE_TEMPLATES];
}

function applyScene(scene: SceneTemplate) {
  // 저장된 프로젝트는 연결·배치 검증에 걸려도 열린다. 문제는 배치 오류 패널에 보이고 고치면 재생할 수 있다.
  loadTemplateProgressive(scene, { lenient: true });
}

/**
 * 매니저·편집기 창에서 프로젝트를 열거나 만들면 장면을 이 창에 올리지 않고 프로젝트마다 편집기 창을 따로 연다.
 * (이미 열려 있으면 메인 프로세스가 그 창으로 포커스한다.) inPlace 는 편집기 창이 시작할 때 받은 프로젝트를 자기 창에 올릴 때만 쓴다.
 */
function launchEditorIfManager(projectPath: string, inPlace = false) {
  if (inPlace) return false;
  return (isElectronManagerWindow() || isElectronEditorWindow()) && openProjectEditorWindow(projectPath);
}

interface ProjectState {
  available: boolean;
  browsing: boolean;
  ready: boolean;
  current: ProjectSummary | null;
  dirty: boolean;
  projects: ProjectSummary[];
  recents: ProjectSummary[];
  root: string | null;
  projectsDir: string | null;
  error: string | null;
  busy: boolean;
  lastSavedAt: string | null;
  creating: boolean;
  leavePrompt: LeaveAction | null;
  setBrowsing: (browsing: boolean) => void;
  setDirty: (dirty: boolean) => void;
  clearError: () => void;
  bootstrap: () => Promise<void>;
  refresh: () => Promise<void>;
  createProject: (name: string, template: SceneTemplate | null, directory?: string) => Promise<boolean>;
  openProject: (projectPath: string, options?: { inPlace?: boolean }) => Promise<boolean>;
  pickProject: () => Promise<boolean>;
  saveProject: () => Promise<boolean>;
  revealProject: (projectPath?: string) => Promise<boolean>;
  revealRoot: () => Promise<boolean>;
  chooseLocation: () => Promise<string | null>;
  deleteProject: (projectPath: string) => Promise<boolean>;
  renameProject: (projectPath: string, name: string) => Promise<boolean>;
  closeToBrowser: () => void;
  openCreateDialog: () => void;
  closeCreateDialog: () => void;
  requestLeave: (action: LeaveAction, projectPath?: string) => void;
  confirmLeaveSave: () => Promise<void>;
  confirmLeaveDiscard: () => Promise<void>;
  cancelLeave: () => void;
}

/** 프로젝트 목록으로 돌아가기 전에 재생을 멈추고 장면·시뮬을 비운다. */
function resetClosedProject() {
  if (!useSceneStore.getState().editing) stop();
  useSimulationStore.getState().reset();
  useSceneStore.getState().clear();
}

export const useProjectStore = create<ProjectState>((set, get) => {
  let pendingLeavePath: string | null = null;

  function hasUnsavedChanges() {
    const { current, dirty } = get();
    return Boolean(current && dirty);
  }

  function finalizeCloseToBrowser() {
    resetClosedProject();
    pendingLeavePath = null;
    set({ current: null, dirty: false, browsing: true, lastSavedAt: null, error: null, leavePrompt: null });
  }

  async function performLeave(action: LeaveAction) {
    const projectPath = pendingLeavePath;
    pendingLeavePath = null;
    switch (action) {
      case "browse":
        // 편집기 창에서는 같은 창에 목록을 그리지 않고, 창을 닫아 매니저를 다시 띄운다.
        // 창이 닫히면 장면·시뮬레이션은 함께 사라지므로 먼저 비우지 않는다 (비우다 실패해도 닫기는 진행되게).
        if (isElectronEditorWindow()) {
          allowAppWindowClose("close");
          return;
        }
        finalizeCloseToBrowser();
        return;
      case "create":
        set({ creating: true, error: null });
        return;
      case "open":
        if (projectPath) {
          await get().openProject(projectPath);
        } else {
          await get().pickProject();
        }
        return;
      case "switchCompany":
        if (isElectronEditorWindow() && switchCompanyWindow()) return;
        finalizeCloseToBrowser();
        if (switchCompanyWindow()) return;
        useCompanyStore.getState().clearCompany();
        return;
      case "closeWindow":
        allowAppWindowClose("close");
        return;
      case "quit":
        allowAppWindowClose("quit");
        return;
    }
  }

  return {
  available: isProjectApiAvailable(),
  browsing: isProjectApiAvailable(),
  ready: false,
  current: null,
  dirty: false,
  projects: [],
  recents: [],
  root: null,
  projectsDir: null,
  error: null,
  busy: false,
  lastSavedAt: null,
  creating: false,
  leavePrompt: null,
  setBrowsing: (browsing) => set({ browsing }),
  setDirty: (dirty) => set({ dirty }),
  clearError: () => set({ error: null }),
  bootstrap: async () => {
    const client = projectClient();
    if (!client) {
      set({ available: false, browsing: false, ready: true });
      return;
    }
    if (get().busy) return;
    // 편집기 창은 매니저에서 프로젝트를 열고 난 뒤 만들어지므로 마이그레이션·목록은 이미 끝났다.
    // 열기(openProject)가 목록을 불러왔다면 같은 디스크 읽기(썸네일 포함)를 다시 하지 않는다.
    if (isElectronEditorWindow() && get().root) {
      set({ ready: true, browsing: false, busy: false, available: true });
      return;
    }
    set({ busy: true, error: null, available: true });
    try {
      const companyId = useCompanyStore.getState().companyId ?? undefined;
      if (!isElectronEditorWindow()) await client.migrate({ templates: templatesForCompany(companyId ?? null), companyId });
      const list = await client.list();
      set({
        projects: list.projects,
        recents: list.recents,
        root: list.root,
        projectsDir: list.projectsDir ?? list.root,
        ready: true,
        browsing: isElectronEditorWindow() ? false : isElectronManagerWindow() ? true : !get().current,
        busy: false,
      });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : String(error),
        ready: true,
        busy: false,
        browsing: isElectronEditorWindow() ? false : isElectronManagerWindow() ? true : !get().current,
      });
    }
  },
  refresh: async () => {
    const client = projectClient();
    if (!client) return;
    try {
      const list = await client.list();
      set({ projects: list.projects, recents: list.recents, root: list.root, projectsDir: list.projectsDir ?? list.root });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) });
    }
  },
  createProject: async (name, template, directory) => {
    const client = projectClient();
    if (!client) return false;
    set({ busy: true, error: null });
    try {
      const companyId = useCompanyStore.getState().companyId ?? undefined;
      const created = await client.create({ name, companyId, template, directory });
      if (launchEditorIfManager(created.path)) {
        set({ busy: false, creating: false });
        await get().refresh();
        return true;
      }
      applyScene(created.scene);
      set({ current: created, browsing: false, dirty: false, lastSavedAt: created.updatedAt, busy: false, creating: false });
      await get().refresh();
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error), busy: false });
      return false;
    }
  },
  openProject: async (projectPath, options) => {
    const client = projectClient();
    if (!client) return false;
    set({ busy: true, error: null });
    try {
      const opened = await client.open(projectPath);
      if (launchEditorIfManager(opened.path, options?.inPlace)) {
        set({ busy: false });
        await get().refresh();
        return true;
      }
      // 편집기 창이 시작할 때 프로젝트를 올리는 경우: 장면을 올리기 전(스플래시)에 이 프로젝트의 서버 에셋을 확인하고 받는다.
      // 실패해도 막지 않는다 (기본 모델 + Download 안내로 열린다)
      if (options?.inPlace && isElectronEditorWindow()) await prepareProjectAssets(opened.scene);
      applyScene(opened.scene);
      set({ current: opened, browsing: false, dirty: false, lastSavedAt: opened.updatedAt, busy: false });
      await get().refresh();
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error), busy: false });
      return false;
    }
  },
  pickProject: async () => {
    const client = projectClient();
    if (!client) return false;
    set({ busy: true, error: null });
    try {
      const picked = await client.pick();
      if (!picked) {
        set({ busy: false });
        return false;
      }
      if (launchEditorIfManager(picked.path)) {
        set({ busy: false });
        await get().refresh();
        return true;
      }
      applyScene(picked.scene);
      set({ current: picked, browsing: false, dirty: false, lastSavedAt: picked.updatedAt, busy: false });
      await get().refresh();
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error), busy: false });
      return false;
    }
  },
  saveProject: async () => {
    const client = projectClient();
    const current = get().current;
    if (!client || !current) return false;
    set({ busy: true, error: null });
    try {
      const scene = buildSceneTemplate({
        id: current.id,
        name: current.name,
        description: "프로젝트 장면입니다.",
      });
      // 썸네일은 부가 정보라 만들지 못해도 저장은 계속한다.
      const thumbnail = await renderMinimapThumbnail().catch(() => null);
      const turntable = await captureTurntable().catch(() => null);
      const saved = await client.save({ path: current.path, scene, thumbnail, turntable });
      set({ current: { ...current, ...saved }, dirty: false, lastSavedAt: saved.updatedAt, busy: false });
      await get().refresh();
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error), busy: false });
      return false;
    }
  },
  revealProject: async (projectPath) => {
    const client = projectClient();
    const target = projectPath ?? get().current?.path;
    if (!client || !target) return false;
    try {
      await client.reveal(target);
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  },
  deleteProject: async (projectPath) => {
    const client = projectClient();
    if (!client) return false;
    set({ busy: true, error: null });
    try {
      await client.delete(projectPath);
      const closing = get().current?.path === projectPath;
      if (closing) finalizeCloseToBrowser();
      set({ busy: false });
      await get().refresh();
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error), busy: false });
      return false;
    }
  },
  renameProject: async (projectPath, name) => {
    const client = projectClient();
    if (!client) return false;
    set({ busy: true, error: null });
    try {
      const renamed = await client.rename({ path: projectPath, name });
      const current = get().current;
      if (current && (current.path === projectPath || current.id === renamed.id)) {
        set({ current: { ...current, ...renamed } });
      }
      set({ busy: false });
      await get().refresh();
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error), busy: false });
      return false;
    }
  },
  revealRoot: async () => {
    const client = projectClient();
    if (!client) return false;
    try {
      await client.revealRoot();
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  },
  chooseLocation: async () => {
    const client = projectClient();
    if (!client) return null;
    try {
      return await client.chooseLocation();
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  },
  // 편집기 창에서 새 프로젝트는 새 창으로 열리므로 현재 프로젝트를 떠나지 않는다 (저장 확인 불필요)
  openCreateDialog: () => {
    if (isElectronEditorWindow()) {
      set({ creating: true, error: null });
      return;
    }
    get().requestLeave("create");
  },
  closeCreateDialog: () => set({ creating: false }),
  closeToBrowser: () => get().requestLeave("browse"),
  requestLeave: (action, projectPath) => {
    if (get().leavePrompt) return;
    pendingLeavePath = projectPath ?? null;
    if (hasUnsavedChanges()) {
      set({ leavePrompt: action });
      return;
    }
    void performLeave(action);
  },
  confirmLeaveSave: async () => {
    const action = get().leavePrompt;
    if (!action) return;
    const saved = await get().saveProject();
    if (!saved) return;
    set({ leavePrompt: null });
    await performLeave(action);
  },
  confirmLeaveDiscard: async () => {
    const action = get().leavePrompt;
    if (!action) return;
    set({ leavePrompt: null });
    await performLeave(action);
  },
  cancelLeave: () => {
    if (!get().leavePrompt) return;
    pendingLeavePath = null;
    set({ leavePrompt: null });
    dismissAppWindowClose();
  },
  };
});

import type { CompanyId } from "@/types/company";
import type { ProjectIpcResult, ProjectOpenResult, ProjectSummary } from "@/types/project";
import type { SceneTemplate } from "@/types/sceneTemplate";

export type ProjectRootInfo = { root: string; projects: string };
export type ProjectListInfo = { projects: ProjectSummary[]; recents: ProjectSummary[]; root: string; projectsDir?: string };
export type ProjectMigrateInfo = {
  created: ProjectSummary[];
  skipped: { id: string; reason: string }[];
  root: string;
};

type ProjectsApi = {
  root: () => Promise<ProjectIpcResult<ProjectRootInfo>>;
  list: () => Promise<ProjectIpcResult<ProjectListInfo>>;
  create: (payload: { name: string; companyId?: CompanyId; template?: SceneTemplate | null; directory?: string }) => Promise<ProjectIpcResult<ProjectOpenResult>>;
  open: (projectPath: string) => Promise<ProjectIpcResult<ProjectOpenResult>>;
  save: (payload: { path: string; scene: SceneTemplate; thumbnail?: Uint8Array | null; turntable?: Uint8Array | null }) => Promise<ProjectIpcResult<ProjectSummary>>;
  readTurntable: (projectPath: string) => Promise<ProjectIpcResult<string | null>>;
  reveal: (projectPath: string) => Promise<ProjectIpcResult<{ revealed: boolean }>>;
  delete: (projectPath: string) => Promise<ProjectIpcResult<{ path: string }>>;
  rename: (payload: { path: string; name: string }) => Promise<ProjectIpcResult<ProjectSummary>>;
  migrate: (payload: { templates: readonly SceneTemplate[]; companyId?: CompanyId }) => Promise<ProjectIpcResult<ProjectMigrateInfo>>;
  pick: () => Promise<ProjectIpcResult<ProjectOpenResult | null>>;
  chooseLocation: () => Promise<ProjectIpcResult<string | null>>;
  revealRoot: () => Promise<ProjectIpcResult<{ revealed: boolean; path: string }>>;
};

export function getProjectsApi(): ProjectsApi | undefined {
  return window.electronApp?.projects;
}

export function isProjectApiAvailable() {
  return !!getProjectsApi();
}

async function unwrap<T>(promise: Promise<ProjectIpcResult<T>>): Promise<T> {
  const result = await promise;
  if (!result || typeof result !== "object") throw new Error("프로젝트 요청이 실패했습니다.");
  if (!result.ok) throw new Error(result.error || "프로젝트 요청이 실패했습니다.");
  return result.data;
}

export function projectClient() {
  const api = getProjectsApi();
  if (!api) return null;
  return {
    root: () => unwrap(api.root()),
    list: () => unwrap(api.list()),
    create: (payload: { name: string; companyId?: CompanyId; template?: SceneTemplate | null; directory?: string }) => unwrap(api.create(payload)),
    open: (projectPath: string) => unwrap(api.open(projectPath)),
    save: (payload: { path: string; scene: SceneTemplate; thumbnail?: Uint8Array | null; turntable?: Uint8Array | null }) => unwrap(api.save(payload)),
    readTurntable: (projectPath: string) => unwrap(api.readTurntable(projectPath)),
    reveal: (projectPath: string) => unwrap(api.reveal(projectPath)),
    delete: (projectPath: string) => unwrap(api.delete(projectPath)),
    rename: (payload: { path: string; name: string }) => unwrap(api.rename(payload)),
    migrate: (payload: { templates: readonly SceneTemplate[]; companyId?: CompanyId }) => unwrap(api.migrate(payload)),
    pick: () => unwrap(api.pick()),
    chooseLocation: () => unwrap(api.chooseLocation()),
    revealRoot: () => unwrap(api.revealRoot()),
  };
}

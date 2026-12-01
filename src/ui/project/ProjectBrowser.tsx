import { useMemo, useState } from "react";
import Button from "@/components/Button";
import Input from "@/components/Input";
import Icon from "@/components/Icon";
import { cn } from "@/lib/style";
import { useCompanyStore } from "@/stores/useCompanyStore";
import { useProjectStore } from "@/stores/useProjectStore";
import type { ProjectSummary } from "@/types/project";
import ProjectTable from "@/ui/project/ProjectTable";
import RecentProjects from "@/ui/project/RecentProjects";
import ProjectDeleteDialog from "@/ui/project/ProjectDeleteDialog";

function projectVisible(project: ProjectSummary, companyId: string | null) {
  return !project.companyId || !companyId || project.companyId === companyId;
}

const PROJECTS_FOOTER = "Documents/Grapicar/Simulator/Projects/";

/** Bridge 프로젝트 매니저 레이아웃. 타이틀바 아래를 채운다. */
export default function ProjectBrowser() {
  const companyId = useCompanyStore((state) => state.companyId);
  const projects = useProjectStore((state) => state.projects);
  const recents = useProjectStore((state) => state.recents);
  const projectsDir = useProjectStore((state) => state.projectsDir);
  const error = useProjectStore((state) => state.error);
  const busy = useProjectStore((state) => state.busy);
  const revealRoot = useProjectStore((state) => state.revealRoot);
  const deleteProject = useProjectStore((state) => state.deleteProject);
  const clearError = useProjectStore((state) => state.clearError);
  const openCreateDialog = useProjectStore((state) => state.openCreateDialog);

  const visibleProjects = useMemo(
    () => projects.filter((project) => projectVisible(project, companyId)),
    [projects, companyId],
  );
  const visibleRecents = useMemo(
    () => recents.filter((project) => projectVisible(project, companyId)),
    [recents, companyId],
  );

  const [query, setQuery] = useState("");
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ProjectSummary | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return visibleProjects;
    return visibleProjects.filter((project) => project.name.toLowerCase().includes(needle));
  }, [visibleProjects, query]);

  const defaultLocation = projectsDir || "";

  const handleSelect = (project: ProjectSummary) => {
    setSelectedPath(project.path);
    if (error) clearError();
  };

  const handleOpen = (project: ProjectSummary) => {
    if (busy) return;
    useProjectStore.getState().requestLeave("open", project.path);
  };

  return (
    <div
      className="project-manager pointer-events-auto absolute inset-x-0 bottom-0 z-[440] flex flex-col bg-[#0a0b0d] text-text-primary"
      style={{ top: "max(calc(var(--titlebar-height) + 1px), calc(env(titlebar-area-height, 0px) + 1px))" }}
    >
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-36 shrink-0 border-r border-white/10 bg-[#0a0b0d] sm:block lg:w-48">
          <nav className="p-2" aria-label="프로젝트 매니저">
            <div
              className={cn(
                "flex items-center gap-2 border-l-2 border-brand-primary bg-white/[0.04] px-3 py-2 text-[13px] font-medium text-text-primary",
              )}
            >
              <Icon icon="Folder" className="size-4 text-brand-primary" />
              프로젝트
            </div>
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-2 border-b border-white/10 px-4 py-3">
            <div className="relative w-[260px] max-w-full shrink-0">
              <Icon icon="Search" className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-offline" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="프로젝트 검색"
                aria-label="프로젝트 검색"
                className="h-9 border-white/10 bg-[var(--titlebar-bg)] pl-8 text-[13px] text-text-primary placeholder:text-offline focus:border-brand-primary focus-visible:ring-0"
              />
            </div>
            <Button
              type="button"
              className="ml-auto h-9 shrink-0 px-3 text-[13px]"
              disabled={busy}
              onClick={() => useProjectStore.getState().requestLeave("open")}
            >
              Import
            </Button>
            <Button
              type="button"
              fill
              className="h-9 shrink-0 text-xs"
              disabled={busy}
              onClick={() => openCreateDialog()}
            >
              New Project
            </Button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-hidden px-4 py-4">
            {error && <p className="shrink-0 text-[13px] text-fault">{error}</p>}
            <RecentProjects
              projects={visibleRecents}
              selectedPath={selectedPath}
              onSelect={handleSelect}
              onOpen={handleOpen}
            />
            <ProjectTable
              projects={filtered}
              selectedPath={selectedPath}
              busy={busy}
              onSelect={handleSelect}
              onOpen={handleOpen}
              onDelete={(project) => setConfirmDelete(project)}
            />
          </div>
        </div>
      </div>

      <footer className="flex shrink-0 items-center gap-2 border-t border-white/10 bg-[var(--titlebar-bg)] px-4 py-2 text-[12px] text-text-secondary">
        <button
          type="button"
          className="flex min-w-0 items-center gap-2 rounded-[4px] outline-none hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand-primary"
          onClick={() => void revealRoot()}
          title={defaultLocation || PROJECTS_FOOTER}
        >
          <Icon icon="Folder" className="size-3.5 shrink-0" />
          <span className="truncate">{PROJECTS_FOOTER}</span>
        </button>
      </footer>

      <ProjectDeleteDialog
        project={confirmDelete}
        busy={busy}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={(path) => {
          setConfirmDelete(null);
          void deleteProject(path);
        }}
      />
    </div>
  );
}

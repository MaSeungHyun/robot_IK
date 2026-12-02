import { useMemo, useState } from "react";
import Button from "@/components/Button";
import Separator from "@/components/Separator";
import DropdownMenu from "@/components/DropdownMenu";
import Input from "@/components/Input";
import Icon from "@/components/Icon";
import { cn } from "@/lib/style";
import { useCompanyStore } from "@/stores/useCompanyStore";
import { useProjectStore } from "@/stores/useProjectStore";
import type { ProjectSummary } from "@/types/project";
import ProjectTable, { type ProjectViewMode } from "@/ui/project/ProjectTable";
import RecentProjects from "@/ui/project/RecentProjects";
import ProjectDeleteDialog from "@/ui/project/ProjectDeleteDialog";
import ProjectRenameDialog from "@/ui/project/ProjectRenameDialog";

function projectVisible(project: ProjectSummary, companyId: string | null) {
  return !project.companyId || !companyId || project.companyId === companyId;
}

const PROJECTS_FOOTER = "Documents/Grapicar/Simulator/Projects/";

const SORT_OPTIONS = [
  { key: "updated", label: "수정순" },
  { key: "name", label: "이름순" },
] as const;
type SortKey = (typeof SORT_OPTIONS)[number]["key"];

const VIEW_BUTTON =
  "flex size-9 items-center justify-center outline-none transition focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-primary";

/** 수정순은 최근 수정한 프로젝트가 위로, 시간이 같으면 이름순. */
function compareProjects(sort: SortKey) {
  return (a: ProjectSummary, b: ProjectSummary) => {
    const byName = a.name.localeCompare(b.name, "ko");
    if (sort === "name") return byName;
    const byDate = String(b.updatedAt ?? "").localeCompare(
      String(a.updatedAt ?? ""),
    );
    return byDate !== 0 ? byDate : byName;
  };
}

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
  const renameProject = useProjectStore((state) => state.renameProject);
  const revealProject = useProjectStore((state) => state.revealProject);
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
  const [sort, setSort] = useState<SortKey>("updated");
  const [view, setView] = useState<ProjectViewMode>("list");
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ProjectSummary | null>(
    null,
  );
  const [renaming, setRenaming] = useState<ProjectSummary | null>(null);

  const takenNames = useMemo(
    () =>
      new Map(
        projects.map((project) => [
          project.name.trim().toLowerCase(),
          project.path,
        ]),
      ),
    [projects],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = needle
      ? visibleProjects.filter((project) =>
          project.name.toLowerCase().includes(needle),
        )
      : visibleProjects.slice();
    return matched.sort(compareProjects(sort));
  }, [visibleProjects, query, sort]);

  const defaultLocation = projectsDir || "";
  const sortLabel =
    SORT_OPTIONS.find((option) => option.key === sort)?.label ?? "";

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
      style={{
        top: "max(calc(var(--titlebar-height) + 1px), calc(env(titlebar-area-height, 0px) + 1px))",
      }}
    >
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[232px] shrink-0 flex-col gap-1.5 border-r border-white/[0.08] bg-[#0d0e11] px-3 py-4">
          <nav aria-label="프로젝트 매니저">
            <div
              aria-current="page"
              className="flex h-9 items-center gap-2.5 rounded-[4px] bg-brand-primary/10 px-2.5 text-sm text-brand-primary"
            >
              <Icon icon="LayoutGrid" className="size-4" />
              프로젝트
              <span className="ml-auto text-xs">{visibleProjects.length}</span>
            </div>
          </nav>
          <div className="mt-auto flex flex-col gap-1.5 border-t border-white/[0.08] pt-3">
            <label
              htmlFor="project-location"
              className="px-0.5 text-xs text-text-secondary"
            >
              저장 위치
            </label>
            <Input
              id="project-location"
              readOnly
              value={defaultLocation || PROJECTS_FOOTER}
              title={defaultLocation || PROJECTS_FOOTER}
              className="h-8 truncate rounded-[4px] border-white/10 bg-[#0a0b0d] px-2 text-xs text-[#c3d3e6] focus:border-brand-primary focus-visible:ring-0"
            />
            <Button
              type="button"
              className="h-[30px] w-full text-xs"
              onClick={() => void revealRoot()}
            >
              탐색기에서 열기
            </Button>
          </div>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col gap-5 overflow-hidden px-7 py-6">
          <div className="flex shrink-0 items-center justify-between gap-4">
            <h1 className="text-[22px] font-bold">프로젝트</h1>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                className="h-9"
                disabled={busy}
                onClick={() => useProjectStore.getState().requestLeave("open")}
              >
                <Icon icon="FolderOpen" className="size-4" />
                불러오기…
              </Button>
              <Button
                type="button"
                fill
                className="h-9 font-semibold"
                disabled={busy}
                onClick={() => openCreateDialog()}
              >
                <Icon icon="Plus" className="size-4" />새 프로젝트
              </Button>
            </div>
          </div>

          {error && <p className="shrink-0 text-[13px] text-fault">{error}</p>}
          <RecentProjects
            projects={visibleRecents}
            selectedPath={selectedPath}
            onSelect={handleSelect}
            onOpen={handleOpen}
          />
          
          <Separator />

          <ProjectTable
            projects={filtered}
            view={view}
            selectedPath={selectedPath}
            busy={busy}
            headerActions={
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Icon
                    icon="Search"
                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-text-secondary"
                  />
                  <Input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="이름으로 검색"
                    aria-label="프로젝트 검색"
                    className="h-9 w-60 rounded-[4px] border-white/10 bg-[#0a0b0d] pl-8 text-sm text-text-primary placeholder:text-offline focus:border-brand-primary focus-visible:ring-0"
                  />
                </div>
                <DropdownMenu
                  align="end"
                  contentClassName="z-[600]"
                  items={SORT_OPTIONS.map((option) => ({
                    label: option.label,
                    onSelect: () => setSort(option.key),
                  }))}
                  trigger={
                    <Button type="button" className="h-9">
                      {sortLabel}
                      <Icon icon="ChevronDown" className="size-3.5" />
                    </Button>
                  }
                />
                <div
                  className="flex overflow-hidden rounded-[4px] border border-white/[0.14]"
                  role="group"
                  aria-label="보기 방식"
                >
                  <button
                    type="button"
                    aria-label="카드로 보기"
                    aria-pressed={view === "card"}
                    onClick={() => setView("card")}
                    className={cn(
                      VIEW_BUTTON,
                      view === "card"
                        ? "bg-brand-primary/15 text-brand-primary"
                        : "text-text-secondary hover:bg-white/10",
                    )}
                  >
                    <Icon icon="LayoutGrid" className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="목록으로 보기"
                    aria-pressed={view === "list"}
                    onClick={() => setView("list")}
                    className={cn(
                      VIEW_BUTTON,
                      view === "list"
                        ? "bg-brand-primary/15 text-brand-primary"
                        : "text-text-secondary hover:bg-white/10",
                    )}
                  >
                    <Icon icon="List" className="size-4" />
                  </button>
                </div>
              </div>
            }
            onSelect={handleSelect}
            onOpen={handleOpen}
            onDelete={(project) => setConfirmDelete(project)}
            onRename={(project) => setRenaming(project)}
            onReveal={(project) => void revealProject(project.path)}
          />
        </main>
      </div>

      <ProjectRenameDialog
        project={renaming}
        busy={busy}
        takenNames={takenNames}
        onCancel={() => setRenaming(null)}
        onConfirm={(path, name) => {
          setRenaming(null);
          void renameProject(path, name);
        }}
      />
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

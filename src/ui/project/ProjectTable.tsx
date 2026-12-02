import type { ReactNode } from "react";
import { cn } from "@/lib/style";
import type { ProjectSummary } from "@/types/project";
import { formatDateTime, formatRelativeDay } from "@/utils/projectDate";
import ProjectActionsMenu, { type ProjectActions } from "@/ui/project/ProjectActionsMenu";
import ProjectCard from "@/ui/project/ProjectCard";
import ProjectThumbnail from "@/ui/project/ProjectThumbnail";

export type ProjectViewMode = "list" | "card";

type ProjectTableProps = ProjectActions & {
  /** 이미 정렬된 목록. */
  projects: ProjectSummary[];
  view: ProjectViewMode;
  selectedPath: string | null;
  busy?: boolean;
  onSelect: (project: ProjectSummary) => void;
  /** "모든 프로젝트" 제목 오른쪽에 놓을 버튼들 */
  headerActions?: ReactNode;
};

const HEAD = "px-3 py-1.5 font-normal";

/** 모든 프로젝트. 목록(표) 또는 카드 보기. 가로 스크롤 없이 행 영역만 세로로 스크롤한다. */
export default function ProjectTable({
  projects,
  view,
  selectedPath,
  busy,
  onSelect,
  headerActions,
  ...actions
}: ProjectTableProps) {
  const scroll = "min-h-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable] scrollbar-thin";

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-1.5" aria-label="전체 프로젝트">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-text-primary">모든 프로젝트</h2>
        {headerActions && <div className="flex items-center gap-2">{headerActions}</div>}
      </div>
      {projects.length === 0 ? (
        <p className="px-3 py-10 text-center text-[13px] text-offline">등록된 프로젝트가 없습니다.</p>
      ) : view === "card" ? (
        <div className={scroll}>
          <div className="grid gap-3 pb-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 220px), 1fr))" }}>
            {projects.map((project) => (
              <ProjectCard
                key={project.path}
                project={project}
                subtitle={`${formatRelativeDay(project.updatedAt)} 수정`}
                selected={selectedPath === project.path}
                onSelect={onSelect}
                onOpen={actions.onOpen}
                overlay={<ProjectActionsMenu project={project} busy={busy} {...actions} />}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className={scroll}>
          <table className="w-full table-fixed border-collapse text-left text-[13px]">
            <thead className="sticky top-0 z-10 bg-[#0a0b0d]">
              <tr className="border-b border-white/10 text-xs text-[#7f93ab]">
                <th className={HEAD}>이름</th>
                <th className={cn(HEAD, "w-56")}>최근 수정한 시간</th>
                <th className={cn(HEAD, "w-14")}>
                  <span className="sr-only">동작</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {projects.map((project) => {
                const selected = selectedPath === project.path;
                return (
                  <tr
                    key={project.path}
                    className={cn(
                      "h-12 cursor-default border-b border-white/[0.07]",
                      selected ? "bg-brand-primary/10" : "hover:bg-white/[0.04]",
                    )}
                    onClick={() => onSelect(project)}
                    onDoubleClick={() => actions.onOpen(project)}
                  >
                    <td className="px-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="h-[30px] w-11 shrink-0 overflow-hidden rounded-[3px] border border-brand-primary/30 bg-[#0f1114]">
                          <ProjectThumbnail src={project.thumbnail} projectPath={project.path} hasTurntable={project.hasTurntable} version={project.updatedAt} alt="" />
                        </div>
                        <span className="truncate text-sm font-semibold text-text-primary">{project.name}</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 text-xs text-text-secondary">{formatDateTime(project.updatedAt)}</td>
                    <td className="px-2">
                      <ProjectActionsMenu project={project} busy={busy} {...actions} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

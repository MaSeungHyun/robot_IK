import { cn } from "@/lib/style";
import Icon from "@/components/Icon";
import type { ProjectSummary } from "@/types/project";
import ProjectThumbnail from "@/ui/project/ProjectThumbnail";

type ProjectTableProps = {
  projects: ProjectSummary[];
  selectedPath: string | null;
  busy?: boolean;
  onSelect: (project: ProjectSummary) => void;
  onOpen: (project: ProjectSummary) => void;
  onDelete: (project: ProjectSummary) => void;
};

function formatModified(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}

/** 전체 프로젝트 표. 수정일 내림차순, 호버 시 삭제. */
export default function ProjectTable({
  projects,
  selectedPath,
  busy,
  onSelect,
  onOpen,
  onDelete,
}: ProjectTableProps) {
  const rows = projects.slice().sort((a, b) => {
    const byDate = String(b.updatedAt).localeCompare(String(a.updatedAt));
    return byDate !== 0 ? byDate : a.name.localeCompare(b.name, "ko");
  });

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label="전체 프로젝트">
      <h2 className="mb-3 shrink-0 text-[13px] font-semibold text-text-primary">모든 프로젝트</h2>
      <div className="min-h-0 flex-1 overflow-auto rounded-[6px] border border-white/10">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="sticky top-0 z-10 bg-[var(--titlebar-bg)]">
            <tr className="border-b border-white/10 text-[12px] text-text-secondary">
              <th className="w-20 px-3 py-2 font-medium">미리보기</th>
              <th className="px-3 py-2 font-medium">이름</th>
              <th className="w-48 px-3 py-2 font-medium">마지막 수정일</th>
              <th className="w-14 px-3 py-2 font-medium"><span className="sr-only">동작</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-10 text-center text-[13px] text-offline">
                  등록된 프로젝트가 없습니다.
                </td>
              </tr>
            ) : (
              rows.map((project) => {
                const selected = selectedPath === project.path;
                return (
                  <tr
                    key={project.path}
                    className={cn(
                      "group cursor-default border-b border-white/10 last:border-b-0",
                      selected ? "bg-brand-primary/15" : "hover:bg-white/[0.03]",
                    )}
                    onClick={() => onSelect(project)}
                    onDoubleClick={() => onOpen(project)}
                  >
                    <td className="px-3 py-2">
                      <div className="h-10 w-16 overflow-hidden rounded-[4px] bg-[var(--titlebar-bg)]">
                        <ProjectThumbnail src={project.thumbnail} alt="" />
                      </div>
                    </td>
                    <td className="max-w-0 px-3 py-2">
                      <span className="block truncate font-medium text-text-primary">{project.name}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-text-secondary">{formatModified(project.updatedAt)}</td>
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        title="프로젝트 삭제"
                        aria-label={`${project.name} 삭제`}
                        disabled={busy}
                        className="flex size-7 items-center justify-center rounded-[4px] text-text-secondary opacity-0 outline-none transition group-hover:opacity-100 hover:bg-white/10 hover:text-text-primary focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-brand-primary disabled:opacity-40"
                        onClick={(event) => {
                          event.stopPropagation();
                          onDelete(project);
                        }}
                      >
                        <Icon icon="Trash" className="size-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

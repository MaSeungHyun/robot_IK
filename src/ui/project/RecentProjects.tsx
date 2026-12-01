import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/style";
import type { ProjectSummary } from "@/types/project";
import ProjectThumbnail from "@/ui/project/ProjectThumbnail";

const CARD_MIN = 220;
const CARD_GAP = 12;

type RecentProjectsProps = {
  projects: ProjectSummary[];
  selectedPath: string | null;
  onSelect: (project: ProjectSummary) => void;
  onOpen: (project: ProjectSummary) => void;
};

function formatModified(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" });
}

/** 최근에 연 프로젝트 카드 한 줄. 창 높이가 680px 이하면 숨긴다. */
export default function RecentProjects({ projects, selectedPath, onSelect, onOpen }: RecentProjectsProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(1);

  const items = useMemo(() => {
    return projects
      .filter((project) => !!project.openedAt)
      .slice()
      .sort((a, b) => String(b.openedAt).localeCompare(String(a.openedAt)));
  }, [projects]);

  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;

    const update = () => {
      const width = el.clientWidth;
      const cols = Math.max(1, Math.floor((width + CARD_GAP) / (CARD_MIN + CARD_GAP)));
      setLimit(cols);
    };

    const observer = new ResizeObserver(update);
    observer.observe(el);
    update();
    return () => observer.disconnect();
  }, [items.length]);

  const visible = items.slice(0, limit);

  return (
    <section className="[@media(max-height:680px)]:hidden" aria-label="최근 프로젝트">
      <h2 className="mb-3 text-[13px] font-semibold text-text-primary">최근 프로젝트</h2>
      {items.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-offline">최근에 연 프로젝트가 없습니다.</p>
      ) : (
        <div
          ref={gridRef}
          className="grid gap-3"
          style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${CARD_MIN}px), 1fr))` }}
        >
          {visible.map((project) => {
            const selected = selectedPath === project.path;
            return (
              <button
                key={project.path}
                type="button"
                onClick={() => onSelect(project)}
                onDoubleClick={() => onOpen(project)}
                className={cn(
                  "bridge-project-card-surface overflow-hidden rounded-[6px] border text-left outline-none transition",
                  selected ? "border-brand-primary" : "border-white/10 hover:border-offline",
                )}
              >
                <div className="aspect-video overflow-hidden bg-[var(--titlebar-bg)]">
                  <ProjectThumbnail src={project.thumbnail} alt="" />
                </div>
                <div className="px-3 py-2">
                  <p className="truncate text-[13px] font-medium text-text-primary">{project.name}</p>
                  <p className="mt-0.5 truncate text-[12px] text-offline">
                    마지막 수정 {formatModified(project.updatedAt)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

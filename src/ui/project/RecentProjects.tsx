import { useEffect, useMemo, useRef, useState } from "react";
import type { ProjectSummary } from "@/types/project";
import { formatRelativeDay } from "@/utils/projectDate";
import ProjectCard from "@/ui/project/ProjectCard";

const CARD_MIN = 220;
const CARD_GAP = 12;

type RecentProjectsProps = {
  projects: ProjectSummary[];
  selectedPath: string | null;
  onSelect: (project: ProjectSummary) => void;
  onOpen: (project: ProjectSummary) => void;
};

/** 최근 작업한 프로젝트 카드 한 줄. 창 높이가 680px 이하면 숨긴다. */
export default function RecentProjects({
  projects,
  selectedPath,
  onSelect,
  onOpen,
}: RecentProjectsProps) {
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
      const cols = Math.max(
        1,
        Math.floor((el.clientWidth + CARD_GAP) / (CARD_MIN + CARD_GAP)),
      );
      setLimit(cols);
    };

    const observer = new ResizeObserver(update);
    observer.observe(el);
    update();
    return () => observer.disconnect();
  }, [items.length]);

  return (
    <section
      className="flex flex-col gap-2.5 [@media(max-height:680px)]:hidden"
      aria-label="최근 작업한 프로젝트"
    >
      <h2 className="text-lg font-semibold text-text-primary">
        최근 작업한 프로젝트
      </h2>
      {items.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-offline">
          최근에 작업한 프로젝트가 없습니다.
        </p>
      ) : (
        <div
          ref={gridRef}
          className="grid gap-3"
          style={{
            gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${CARD_MIN}px), 1fr))`,
          }}
        >
          {items.slice(0, limit).map((project) => (
            <ProjectCard
              key={project.path}
              project={project}
              subtitle={`${formatRelativeDay(project.updatedAt)} 수정`}
              selected={selectedPath === project.path}
              onSelect={onSelect}
              onOpen={onOpen}
            />
          ))}
        </div>
      )}
    </section>
  );
}

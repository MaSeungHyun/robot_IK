import type { ReactNode } from "react";
import { cn } from "@/lib/style";
import type { ProjectSummary } from "@/types/project";
import ProjectThumbnail from "@/ui/project/ProjectThumbnail";

type ProjectCardProps = {
  project: ProjectSummary;
  subtitle: string;
  selected: boolean;
  onSelect: (project: ProjectSummary) => void;
  onOpen: (project: ProjectSummary) => void;
  /** 카드 오른쪽 위에 겹쳐 놓는 요소(⋯ 메뉴). */
  overlay?: ReactNode;
};

/** 최근 프로젝트·카드 보기 공통 카드: 썸네일, 이름, 보조 문구. */
export default function ProjectCard({ project, subtitle, selected, onSelect, onOpen, overlay }: ProjectCardProps) {
  return (
    <div className="group relative min-w-0">
      <button
        type="button"
        onClick={() => onSelect(project)}
        onDoubleClick={() => onOpen(project)}
        className={cn(
          "flex w-full min-w-0 flex-col gap-2.5 rounded-[6px] border bg-[#15161a] p-2 text-left text-text-primary outline-none transition focus-visible:ring-2 focus-visible:ring-brand-primary",
          selected ? "border-brand-primary ring-1 ring-brand-primary" : "border-white/10 hover:border-brand-primary/40",
        )}
      >
        <div className="h-[104px] overflow-hidden rounded-[4px] bg-[#0f1114]">
          <ProjectThumbnail src={project.thumbnail} projectPath={project.path} hasTurntable={project.hasTurntable} version={project.updatedAt} alt="" />
        </div>
        <div className="flex min-w-0 flex-col gap-1 px-1 pb-1">
          <span className="truncate text-sm font-semibold">{project.name}</span>
          <span className="truncate text-xs text-text-secondary">{subtitle}</span>
        </div>
      </button>
      {overlay ? (
        <div className="absolute top-3 right-3 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 has-[[data-state=open]]:opacity-100">
          <div className="rounded-[4px] bg-black/60 backdrop-blur-sm">{overlay}</div>
        </div>
      ) : null}
    </div>
  );
}

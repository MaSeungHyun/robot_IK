import DropdownMenu from "@/components/DropdownMenu";
import Icon from "@/components/Icon";
import { cn } from "@/lib/style";
import type { ProjectSummary } from "@/types/project";

export type ProjectActions = {
  onOpen: (project: ProjectSummary) => void;
  onRename: (project: ProjectSummary) => void;
  onReveal: (project: ProjectSummary) => void;
  onDelete: (project: ProjectSummary) => void;
};

type ProjectActionsMenuProps = ProjectActions & {
  project: ProjectSummary;
  busy?: boolean;
  className?: string;
};

/** 표 행·카드 공통 ⋯ 메뉴: 열기, 이름 변경, 폴더에서 보기, 삭제. */
export default function ProjectActionsMenu({
  project,
  busy,
  className,
  onOpen,
  onRename,
  onReveal,
  onDelete,
}: ProjectActionsMenuProps) {
  return (
    <DropdownMenu
      align="end"
      contentClassName="z-[600]"
      items={[
        { label: "프로젝트 열기", disabled: busy, onSelect: () => onOpen(project) },
        { label: "이름 변경", disabled: busy, onSelect: () => onRename(project) },
        { label: "폴더에서 보기", onSelect: () => onReveal(project) },
        { label: "삭제…", danger: true, disabled: busy, onSelect: () => onDelete(project) },
      ]}
      trigger={
        <button
          type="button"
          aria-label={`${project.name} 더보기`}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          className={cn(
            "flex size-8 items-center justify-center rounded-[4px] text-text-secondary outline-none transition hover:bg-white/10 hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand-primary data-[state=open]:bg-white/10",
            className,
          )}
        >
          <Icon icon="Ellipsis" className="size-4" />
        </button>
      }
    />
  );
}

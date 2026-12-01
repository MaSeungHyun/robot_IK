import Button from "@/components/Button";
import type { ProjectSummary } from "@/types/project";

/** 프로젝트 매니저에서 폴더 삭제를 확인하는 대화상자. 매니저 영역 안에 겹친다. */
export default function ProjectDeleteDialog({
  project,
  busy,
  onCancel,
  onConfirm,
}: {
  project: ProjectSummary | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (path: string) => void;
}) {
  if (!project) return null;
  return (
    <div className="absolute inset-0 z-[20] flex items-center justify-center bg-black/60 p-4" role="presentation" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-project-title"
        data-keeps-shortcuts=""
        className="w-[360px] max-w-[calc(100%-2rem)] rounded-[6px] border border-white/10 bg-[var(--titlebar-bg)] p-4 text-text-primary shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="delete-project-title" className="text-[16px] font-semibold">
          프로젝트 삭제
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-text-secondary">
          &apos;{project.name}&apos; 프로젝트 폴더를 삭제합니다. 이 작업은 되돌릴 수 없습니다.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" className="h-8 px-3 text-[13px]" onClick={onCancel}>
            취소
          </Button>
          <Button
            type="button"
            danger
            className="h-8 px-3 text-[13px]"
            disabled={busy}
            onClick={() => onConfirm(project.path)}
          >
            삭제
          </Button>
        </div>
      </div>
    </div>
  );
}

import { useState } from "react";
import Button from "@/components/Button";
import Input from "@/components/Input";
import type { ProjectSummary } from "@/types/project";

type ProjectRenameDialogProps = {
  project: ProjectSummary | null;
  busy?: boolean;
  /** 이미 쓰이는 이름(소문자·trim) → 그 프로젝트 경로. 자기 자신의 이름은 허용한다. */
  takenNames: ReadonlyMap<string, string>;
  onCancel: () => void;
  onConfirm: (path: string, name: string) => void;
};

/** 프로젝트 이름 변경 대화상자. 매니저 영역 안에 겹친다. 프로젝트가 바뀔 때마다 새 입력 상태로 시작한다. */
export default function ProjectRenameDialog({ project, busy, takenNames, onCancel, onConfirm }: ProjectRenameDialogProps) {
  if (!project) return null;
  return <RenameForm key={project.path} project={project} busy={busy} takenNames={takenNames} onCancel={onCancel} onConfirm={onConfirm} />;
}

function RenameForm({
  project,
  busy,
  takenNames,
  onCancel,
  onConfirm,
}: Omit<ProjectRenameDialogProps, "project"> & { project: ProjectSummary }) {
  const [name, setName] = useState(project.name);
  const trimmed = name.trim();
  const owner = takenNames.get(trimmed.toLowerCase());
  const duplicate = owner !== undefined && owner !== project.path;
  const canSubmit = !busy && trimmed.length > 0 && trimmed !== project.name && !duplicate;

  const submit = () => {
    if (canSubmit) onConfirm(project.path, trimmed);
  };

  return (
    <div className="absolute inset-0 z-[20] flex items-center justify-center bg-black/60 p-4" role="presentation" onClick={onCancel}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="rename-project-title"
        data-keeps-shortcuts=""
        className="w-[360px] max-w-[calc(100%-2rem)] rounded-[6px] border border-white/10 bg-[var(--titlebar-bg)] p-4 text-text-primary shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
        }}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <h2 id="rename-project-title" className="text-[16px] font-semibold">
          이름 변경
        </h2>
        <label className="mt-3 flex flex-col gap-2 text-[13px] text-text-secondary">
          프로젝트 이름
          <Input
            autoFocus
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            aria-invalid={duplicate}
            aria-describedby={duplicate ? "rename-project-error" : undefined}
            className="h-9 text-[13px]"
          />
          {duplicate && (
            <span id="rename-project-error" role="alert" className="text-xs text-fault">
              같은 이름의 프로젝트가 이미 있습니다.
            </span>
          )}
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" className="h-8 px-3 text-[13px]" onClick={onCancel}>
            취소
          </Button>
          <Button type="submit" fill className="h-8 px-3 text-[13px]" disabled={!canSubmit}>
            변경
          </Button>
        </div>
      </form>
    </div>
  );
}

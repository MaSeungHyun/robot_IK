import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Dialog } from "radix-ui";
import Button from "@/components/Button";
import Icon from "@/components/Icon";
import IconButton from "@/components/IconButton";
import { BLANK_TEMPLATE_ID, blankSceneTemplate } from "@/stores/useProjectStore";
import type { SceneTemplate } from "@/types/sceneTemplate";
import CreateProjectPreview from "@/ui/project/CreateProjectPreview";

const NAME_MAX = 80;

type CreateProjectDialogProps = {
  open: boolean;
  templates: SceneTemplate[];
  defaultLocation: string;
  busy?: boolean;
  /** 이미 쓰이는 프로젝트 이름(소문자·trim). */
  takenNames: ReadonlySet<string>;
  /** 생성 요청이 실패했을 때 스토어의 오류 문구. */
  error?: string | null;
  onClearError: () => void;
  onClose: () => void;
  onBrowse: () => Promise<string | null>;
  onCreate: (name: string, template: SceneTemplate | null, directory: string) => Promise<boolean>;
};

/** Grapicar-Bridge CreateProjectDialog 레이아웃을 따른 새 프로젝트 대화상자. 템플릿 선택은 Simulator 전용. */
export default function CreateProjectDialog({
  open,
  templates,
  defaultLocation,
  busy,
  takenNames,
  error,
  onClearError,
  onClose,
  onBrowse,
  onCreate,
}: CreateProjectDialogProps) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [templateId, setTemplateId] = useState(BLANK_TEMPLATE_ID);
  const [location, setLocation] = useState(defaultLocation);
  const [browsing, setBrowsing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setTemplateId(BLANK_TEMPLATE_ID);
    setLocation(defaultLocation);
  }, [open, defaultLocation]);

  const options = useMemo(() => templates, [templates]);
  const selected = options.find((template) => template.id === templateId) ?? options[0];
  const trimmed = name.trim();
  const locked = !!busy || browsing;
  const duplicate = takenNames.has(trimmed.toLowerCase());
  const canCreate = !!trimmed && !!location && !locked && trimmed.length <= NAME_MAX && !duplicate;

  const handleBrowse = () => {
    setBrowsing(true);
    void onBrowse()
      .then((next) => {
        if (next) setLocation(next);
      })
      .finally(() => setBrowsing(false));
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canCreate) return;
    const template = selected?.id === BLANK_TEMPLATE_ID ? blankSceneTemplate(trimmed) : selected ?? null;
    void onCreate(trimmed, template, location);
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !locked) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[530] bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          data-keeps-shortcuts=""
          className="fixed top-1/2 left-1/2 z-[530] grid max-h-[90vh] w-[calc(100%-2rem)] max-w-3xl min-w-0 -translate-x-1/2 -translate-y-1/2 gap-0 overflow-x-hidden overflow-y-auto rounded-md border border-white/10 bg-linear-to-br from-bg-primary to-[var(--titlebar-bg)] p-0 text-text-primary shadow-lg outline-none"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            input.current?.focus();
          }}
          onEscapeKeyDown={(event) => {
            if (locked) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (locked) event.preventDefault();
          }}
        >
          <div className="relative border-b border-white/10 px-5 py-5">
            <Dialog.Title className="text-center text-xl font-semibold leading-none">New Project</Dialog.Title>
            <Dialog.Description className="sr-only">
              프로젝트 이름, 템플릿, 저장 위치를 선택하여 Factory Simulator 프로젝트를 생성합니다.
            </Dialog.Description>
            <IconButton
              icon="X"
              label="프로젝트 생성 닫기"
              disabled={locked}
              onClick={onClose}
              className="absolute top-3 right-3 size-9"
            />
          </div>

          <form className="min-w-0" onSubmit={handleSubmit}>
            <div className="grid min-w-0 gap-8 p-6 sm:grid-cols-[280px_minmax(0,1fr)] sm:p-8">
              <CreateProjectPreview name={name} />

              <div className="min-w-0 space-y-4">
                <label className="bridge-label" htmlFor="new-project-name">
                  <span>Project Name</span>
                  <input
                    ref={input}
                    id="new-project-name"
                    className="bridge-field h-11 bg-[#0a0b0d]"
                    placeholder="New Project"
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      if (error) onClearError();
                    }}
                    aria-invalid={duplicate}
                    aria-describedby={duplicate || error ? "new-project-error" : undefined}
                    maxLength={NAME_MAX}
                    disabled={locked}
                    required
                    autoComplete="off"
                  />
                  {(duplicate || error) && (
                    <span id="new-project-error" role="alert" className="text-xs text-fault">
                      {duplicate ? "같은 이름의 프로젝트가 이미 있습니다." : error}
                    </span>
                  )}
                </label>

                <label className="bridge-label min-w-0" htmlFor="new-project-template">
                  <span>Template</span>
                  <span className="relative block min-w-0">
                    <select
                      id="new-project-template"
                      className="bridge-field h-11 min-w-0 max-w-full appearance-none bg-[#0a0b0d] pr-9!"
                      value={selected?.id ?? BLANK_TEMPLATE_ID}
                      onChange={(event) => setTemplateId(event.target.value)}
                      disabled={locked}
                      aria-label="템플릿"
                    >
                      {options.map((template) => (
                        <option key={template.id} value={template.id}>
                          {template.name}
                        </option>
                      ))}
                    </select>
                    <Icon icon="ChevronDown" className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-text-secondary" />
                  </span>
                </label>

                <label className="bridge-label" htmlFor="new-project-location">
                  <span>Location</span>
                  <input
                    id="new-project-location"
                    className="bridge-field h-11 bg-[#0a0b0d] text-xs"
                    value={location}
                    title={location}
                    readOnly
                    disabled={locked}
                  />
                </label>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={locked}
                    onClick={handleBrowse}
                    className="h-8 px-3 text-xs text-text-secondary hover:bg-bg-primary hover:text-text-primary"
                  >
                    <Icon icon="Folder" className="size-4" />
                    Browse
                  </Button>
                </div>

              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-white/10 px-5 py-4">
              <Button
                type="button"
                disabled={locked}
                onClick={onClose}
                className="h-9 border-white/10 bg-bg-primary px-4 text-text-primary hover:border-offline hover:bg-bg-primary"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!canCreate}
                fill
                className="h-9 min-w-24 px-4"
              >
                {busy ? "준비 중…" : "Create"}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

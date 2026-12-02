import type { ReactNode } from "react";
import { AlertDialog } from "radix-ui";
import Button from "@/components/Button";

type ConfirmDialogProps = {
  /** 다이얼로그를 여는 요소. `asChild`로 감싸므로 하나의 버튼이어야 한다. */
  trigger?: ReactNode;
  /** 제어 모드. 지정하면 Root 가 이 값을 따른다. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** 확인 버튼을 위험 동작 색으로 표시한다. */
  danger?: boolean;
  onConfirm: () => void;
  /** true 이면 확인 버튼을 비활성화한다. */
  confirmDisabled?: boolean;
  /** false 이면 확인 후에도 창을 열어 둔다 (비동기 삭제 실패 메시지를 보여 줄 때). */
  closeOnConfirm?: boolean;
};

/** Radix AlertDialog 기반 확인창. 포커스는 취소 버튼에서 시작하고 Esc로 닫힌다. */
export default function ConfirmDialog({
  trigger,
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "취소",
  danger = false,
  onConfirm,
  confirmDisabled = false,
  closeOnConfirm = true,
}: ConfirmDialogProps) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger> : null}
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-500 bg-black/60" />
        <AlertDialog.Content
          data-keeps-shortcuts=""
          className="fixed left-1/2 top-1/2 z-500 w-[360px] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-white/15 bg-bg-primary p-4 text-text-primary shadow-2xl outline-none"
        >
          <AlertDialog.Title className="text-sm font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-xs leading-relaxed text-text-secondary whitespace-pre-line">
            {description}
          </AlertDialog.Description>
          <div className="mt-4 flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button type="button" disabled={confirmDisabled}>{cancelLabel}</Button>
            </AlertDialog.Cancel>
            {closeOnConfirm ? (
            <AlertDialog.Action asChild>
              <Button type="button" danger={danger} disabled={confirmDisabled} onClick={onConfirm}>
                {confirmLabel}
              </Button>
            </AlertDialog.Action>
            ) : (
              <Button type="button" danger={danger} disabled={confirmDisabled} onClick={onConfirm}>
                {confirmLabel}
              </Button>
            )}
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

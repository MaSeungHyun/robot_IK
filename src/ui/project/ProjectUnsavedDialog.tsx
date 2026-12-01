import { Dialog } from "radix-ui";
import Button from "@/components/Button";
import { useProjectStore } from "@/stores/useProjectStore";

/** 저장하지 않은 변경이 있을 때 프로젝트를 떠나기 전에 확인한다. */
export default function ProjectUnsavedDialog() {
  const leavePrompt = useProjectStore((state) => state.leavePrompt);
  const busy = useProjectStore((state) => state.busy);
  const projectName = useProjectStore((state) => state.current?.name);
  const confirmLeaveSave = useProjectStore((state) => state.confirmLeaveSave);
  const confirmLeaveDiscard = useProjectStore((state) => state.confirmLeaveDiscard);
  const cancelLeave = useProjectStore((state) => state.cancelLeave);
  const open = leavePrompt !== null;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !useProjectStore.getState().busy) cancelLeave();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[540] bg-black/60" />
        <Dialog.Content
          aria-describedby="unsaved-leave-description"
          data-keeps-shortcuts=""
          className="fixed top-1/2 left-1/2 z-[540] w-[min(420px,100%)] -translate-x-1/2 -translate-y-1/2 rounded-[6px] border border-white/10 bg-[var(--titlebar-bg)] p-4 text-text-primary shadow-2xl outline-none"
          onPointerDownOutside={(event) => {
            if (busy) event.preventDefault();
          }}
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <Dialog.Title className="text-[16px] font-semibold">저장하시겠습니까?</Dialog.Title>
          <Dialog.Description id="unsaved-leave-description" className="mt-2 text-[13px] leading-relaxed text-text-secondary">
            {projectName
              ? `'${projectName}' 프로젝트에 저장하지 않은 변경 사항이 있습니다.`
              : "저장하지 않은 변경 사항이 있습니다."}
          </Dialog.Description>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" className="h-8 px-3 text-[13px]" disabled={busy} onClick={cancelLeave}>
              취소
            </Button>
            <Button type="button" className="h-8 px-3 text-[13px]" disabled={busy} onClick={() => void confirmLeaveDiscard()}>
              저장 안 함
            </Button>
            <Button type="button" fill className="h-8 px-3 text-[13px]" disabled={busy} onClick={() => void confirmLeaveSave()}>
              저장
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

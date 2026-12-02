import { Dialog } from "radix-ui";
import Button from "@/components/Button";
import { APP_WINDOW_TITLE } from "@/hooks/useNativeWindowTitle";
import { isMac, menuMod, type HelpKind } from "@/ui/project/appMenus";

/** 타이틀바 Help의 단축키 / 버전 정보 대화상자. */
export default function AppHelpDialog({
  kind,
  onClose,
}: {
  kind: Exclude<HelpKind, null>;
  onClose: () => void;
}) {
  const version = window.electronApp?.appVersion ?? "0.0.0";
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[530] bg-black/60" />
        <Dialog.Content
          aria-describedby={undefined}
          data-keeps-shortcuts=""
          className="fixed top-1/2 left-1/2 z-[530] w-[min(420px,100%)] -translate-x-1/2 -translate-y-1/2 rounded-[6px] border border-white/10 bg-[var(--titlebar-bg)] p-4 text-text-primary shadow-2xl outline-none"
        >
          {kind === "about" ? (
            <>
              <Dialog.Title className="text-[16px] font-semibold">버전 정보</Dialog.Title>
              <p className="mt-2 text-[13px] leading-relaxed text-text-secondary">
                {APP_WINDOW_TITLE}
                <span className="mt-1 block text-offline">{version}</span>
              </p>
            </>
          ) : (
            <>
              <Dialog.Title className="text-[16px] font-semibold">단축키</Dialog.Title>
              <ul className="mt-3 space-y-1.5 text-[12px] text-text-secondary">
                <li>저장 — {menuMod}S</li>
                <li>실행 취소 / 다시 실행 — {menuMod}Z / {isMac ? "⇧⌘Z" : "Ctrl+Y"}</li>
                <li>복사 / 붙여넣기 / 복제 — {menuMod}C / {menuMod}V / {menuMod}D</li>
                <li>삭제 — Del</li>
                <li>선택 / 이동 / 회전 / 연결 — W / G / R / L</li>
                <li>선택 항목으로 이동 — F</li>
                <li>미니맵 — M</li>
                <li>카메라 프리셋 (재생 중) — 1~0, 저장은 Shift+1~0</li>
                {import.meta.env.DEV ? <li>성능 오버레이 — Shift+P</li> : null}
              </ul>
            </>
          )}
          <div className="mt-4 flex justify-end">
            <Button type="button" className="h-8 px-3 text-[13px]" onClick={onClose}>
              닫기
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

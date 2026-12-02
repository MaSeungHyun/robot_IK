import { useEffect, useState } from "react";
import {
  closeCurrentAppWindow,
  isAppWindowMaximized,
  isMacAppWindow,
  isWindowsAppWindow,
  minimizeAppWindow,
  onAppWindowMaximizeChange,
  toggleMaximizeAppWindow,
} from "@/lib/appWindow";
import { isElectron } from "@/lib/isElectron";
import { cn } from "@/lib/style";

/** 헤더(40px, border-box)보다 1px 낮춰 위쪽에 붙여, 아래 border-b 와 hover 가 겹치지 않게 한다. */
const controlHeight = "h-[calc(var(--editor-header-height)-1px)]";

const buttonClass = cn(
  "titlebar-no-drag flex w-12 shrink-0 items-center justify-center text-text-primary/80 outline-none transition",
  "hover:bg-white/10 hover:text-text-primary focus-visible:bg-white/10",
  controlHeight,
);

/** 편집기 헤더 오른쪽 끝의 창 최소화·최대화·닫기. 웹·맥(신호등)·윈도우(네이티브 캡션)에서는 쓰지 않는다. */
export default function WindowControls() {
  const visible = isElectron() && !isMacAppWindow() && !isWindowsAppWindow();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!visible) return;
    void isAppWindowMaximized().then(setMaximized);
    return onAppWindowMaximizeChange(setMaximized);
  }, [visible]);

  if (!visible) return null;

  return (
    <div role="group" aria-label="창 조절" className={cn("titlebar-no-drag -mr-2 ml-1 flex shrink-0 self-start bg-bg-primary", controlHeight)}>
      <button type="button" aria-label="최소화" className={buttonClass} onClick={() => minimizeAppWindow()}>
        <svg viewBox="0 0 10 10" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="0.9" aria-hidden>
          <path d="M1.5 5h7" />
        </svg>
      </button>
      <button
        type="button"
        aria-label={maximized ? "이전 크기로" : "최대화"}
        className={buttonClass}
        onClick={() => {
          void toggleMaximizeAppWindow().then(setMaximized);
        }}
      >
        {maximized ? (
          <svg viewBox="0 0 10 10" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="0.9" aria-hidden>
            <path d="M3 3.5h4.5V8H3z" />
            <path d="M4.5 3.5V2H9v4.5H7.5" />
          </svg>
        ) : (
          <svg viewBox="0 0 10 10" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="0.9" aria-hidden>
            <rect x="1.75" y="1.75" width="6.5" height="6.5" />
          </svg>
        )}
      </button>
      <button
        type="button"
        aria-label="닫기"
        className={cn(buttonClass, "hover:bg-[#c42b1c] hover:text-white")}
        onClick={() => closeCurrentAppWindow()}
      >
        <svg viewBox="0 0 10 10" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="0.9" aria-hidden>
          <path d="M2 2l6 6M8 2L2 8" />
        </svg>
      </button>
    </div>
  );
}

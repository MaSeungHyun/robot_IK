import { useEffect, useMemo, useRef } from "react";
import Icon from "@/components/Icon";
import useCollisionWarnings from "@/hooks/useCollisionWarnings";
import { useLogStore, type LogEntry, type LogLevel } from "@/stores/useLogStore";
import { cn } from "@/lib/style";

const LEVEL: Record<LogLevel, { label: string; className?: string }> = {
  info: { label: "INFO" },
  warning: { label: "WARN", className: "text-warning" },
  error: { label: "ERROR", className: "text-fault" },
};
const time = (at: number) =>
  new Date(at).toLocaleTimeString("ko-KR", { hour12: false });

/** 로그 항목을 터미널 한 줄 문자열(`시간 [LEVEL] 내용`)로 변환한다. */
const formatEntry = (entry: LogEntry) => {
  const base = `${time(entry.at)} [${LEVEL[entry.level].label}] ${entry.message}`;
  return entry.detail ? `${base} - ${entry.detail}` : base;
};

/** 연속된 같은 레벨의 로그를 한 덩어리로 묶어 DOM 노드 수를 줄인다. */
function groupByLevel(entries: readonly LogEntry[]) {
  const groups: { key: number; level: LogLevel; text: string }[] = [];
  for (const entry of entries) {
    const line = formatEntry(entry);
    const last = groups[groups.length - 1];
    if (last && last.level === entry.level) last.text += `\n${line}`;
    else groups.push({ key: entry.id, level: entry.level, text: line });
  }
  return groups;
}

/** Collision-risk status line, live collision warnings and the app log (oldest first, newest at the bottom). */
export default function LogPanel() {
  const warnings = useCollisionWarnings();
  const entries = useLogStore((state) => state.entries);
  const clear = useLogStore((state) => state.clear);
  const terminal = useRef<HTMLPreElement>(null);
  const hasWarnings = warnings.length > 0;
  const groups = useMemo(() => groupByLevel(entries), [entries]);

  // Keep the newest entry in view.
  useEffect(() => {
    terminal.current?.scrollTo({ top: terminal.current.scrollHeight });
  }, [entries]);

  return (
    <section aria-label="로그" className="flex min-h-0 flex-col gap-2">
      <p
        role="status"
        className={cn(
          "flex items-center gap-1.5 text-xs",
          hasWarnings ? "text-warning" : "text-text-secondary",
        )}
      >
        <Icon
          icon={hasWarnings ? "TriangleAlert" : "CircleCheck"}
          aria-hidden="true"
          className={cn("size-4 shrink-0", !hasWarnings && "text-safe")}
        />
        {hasWarnings
          ? `설비 배치 문제 발생 가능 · ${warnings.length}건`
          : "충돌 위험 없음"}
      </p>
      {hasWarnings && (
        <ul className="max-h-28 space-y-1 overflow-y-auto pr-1 scrollbar-thin">
          {warnings.map((warning) => (
            <li
              key={warning.id}
              className="rounded-md border border-warning/25 bg-warning/10 px-2 py-1 text-[11px] leading-4 text-warning"
            >
              <span className="whitespace-pre-wrap">{warning.message}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between border-t border-white/10 pt-2">
        <span className="text-[11px] text-text-secondary">
          로그 {entries.length}건
        </span>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={clear}
            className="text-[11px] text-text-secondary hover:text-text-primary"
          >
            지우기
          </button>
        )}
      </div>
      <pre
        ref={terminal}
        className="m-0 max-h-72 min-h-24 overflow-auto rounded-md border border-white/10 bg-black/80 px-2.5 py-2 font-mono text-[11px] leading-5 text-text-primary whitespace-pre select-text [scrollbar-width:thin]"
      >
        {entries.length === 0
          ? "기록된 로그가 없습니다."
          : groups.map((group, index) => (
              <span key={group.key} className={LEVEL[group.level].className}>
                {index > 0 ? "\n" : ""}
                {group.text}
              </span>
            ))}
      </pre>
    </section>
  );
}

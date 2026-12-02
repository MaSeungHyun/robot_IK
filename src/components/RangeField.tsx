import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/style";

type Props = {
  label: string;
  value: number;
  /** 막대가 나타내는 범위. 입력란에서는 이 범위를 넘는 값도 쓸 수 있다. */
  min: number;
  max: number;
  step?: number;
  /** 입력란에서 허용하는 절대 한계. 기본은 제한 없음. 벗어나는 값은 이상한 값으로 보고 되돌린다. */
  hardMin?: number;
  hardMax?: number;
  onChange: (value: number) => void;
  /** 막대 위에 보이는 글자. 기본은 step 의 소수 자릿수에 맞춘 숫자. */
  format?: (value: number) => string;
  disabled?: boolean;
  className?: string;
};

/** 3px 이상 움직이면 클릭이 아니라 드래그로 본다. */
const DRAG_THRESHOLD = 3;

function decimalsOf(step: number): number {
  const text = String(step);
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}

/** 입력 글자를 숫자로 읽는다. 비었거나 숫자가 아니면 null. */
function parseInput(text: string): number | null {
  const trimmed = text.trim().replace(",", ".");
  if (trimmed === "") return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/**
 * Blender 스타일 숫자 막대. 숫자는 막대 위에 쓰여 있고, 좌우로 끌면 값이 바뀌며,
 * 끌지 않고 누르면 입력란으로 바뀐다. 입력은 음수·양수 모두 자유롭고 입력하는 대로 바로 반영되지만,
 * 확정(Enter·바깥 클릭) 때 숫자가 아니거나 허용 한계를 벗어나면 수정 전 값으로 되돌린다. Esc 도 되돌린다.
 */
export default function RangeField({
  label,
  value,
  min,
  max,
  step = 1,
  hardMin = -Infinity,
  hardMax = Infinity,
  onChange,
  format,
  disabled = false,
  className,
}: Props) {
  const decimals = decimalsOf(step);
  const show = (v: number) => (format ? format(v) : v.toFixed(decimals));
  const inRange = (v: number) => v >= hardMin && v <= hardMax;

  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  /** 입력을 시작하기 직전 값. 되돌릴 때 쓴다. */
  const original = useRef(value);
  const drag = useRef<{ startX: number; moved: boolean } | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  const ratio = max === min ? 0 : Math.min(1, Math.max(0, (value - min) / (max - min)));

  const startEditing = () => {
    if (disabled) return;
    original.current = value;
    setText(String(Number(value.toFixed(Math.max(decimals, 4)))));
    setEditing(true);
  };

  const finish = (revert: boolean) => {
    const parsed = parseInput(text);
    if (revert || parsed === null || !inRange(parsed)) {
      if (value !== original.current) onChange(original.current);
    } else if (parsed !== value) {
      onChange(parsed);
    }
    setEditing(false);
  };

  const fromPointer = (clientX: number) => {
    const rect = bar.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const raw = min + Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * (max - min);
    const snapped = Number((Math.round(raw / step) * step).toFixed(decimals));
    const next = Math.min(hardMax, Math.max(hardMin, snapped));
    if (next !== value) onChange(next);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    if (!state.moved && Math.abs(event.clientX - state.startX) < DRAG_THRESHOLD) return;
    state.moved = true;
    fromPointer(event.clientX);
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (state && !state.moved) startEditing();
  };

  const onBarKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (event.key === "Enter") {
      event.preventDefault();
      startEditing();
      return;
    }
    const direction = event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    const next = Number((value + direction * step * (event.shiftKey ? 10 : 1)).toFixed(decimals));
    onChange(Math.min(hardMax, Math.max(hardMin, next)));
  };

  const base = "relative h-5 w-[198px] shrink-0 overflow-hidden rounded-xs border border-text-secondary/50 bg-bg-primary text-[11px] tabular-nums";

  if (editing) {
    return (
      <input
        ref={input}
        type="text"
        inputMode="decimal"
        value={text}
        aria-label={label}
        autoFocus
        spellCheck={false}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          // 올바른 숫자이면 입력하는 대로 바로 반영한다. "-" 처럼 아직 덜 쓴 글자는 건너뛴다.
          const parsed = parseInput(next);
          if (parsed !== null && inRange(parsed) && parsed !== value) onChange(parsed);
        }}
        onBlur={() => finish(false)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finish(false);
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            finish(true);
          }
        }}
        className={cn(base, "border-brand-primary px-2 text-center font-medium text-text-primary outline-none", className)}
      />
    );
  }

  return (
    <div
      ref={bar}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={show(value)}
      aria-disabled={disabled}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onKeyDown={onBarKeyDown}
      className={cn(
        base,
        "cursor-ew-resize select-none touch-none outline-none hover:border-text-secondary/70 focus-visible:border-brand-primary",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      <div aria-hidden className="absolute inset-y-0 left-0 bg-brand-primary/75" style={{ width: `${ratio * 100}%` }} />
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-medium text-text-primary">{show(value)}</span>
    </div>
  );
}

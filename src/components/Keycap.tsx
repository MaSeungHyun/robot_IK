import type { ReactNode } from "react";
import { cn } from "@/lib/style";

/** Rounded shortcut pill used by the Footer and the bottom-center active-phase hint. */
export default function Keycap({
  shortcut,
  icon,
  label,
  active = false,
  disabled = false,
  accent,
  onClick,
}: {
  shortcut?: string;
  icon?: ReactNode;
  label: string;
  active?: boolean;
  disabled?: boolean;
  /** Optional highlight colour (e.g. axis lock) applied when `active`. */
  accent?: string;
  onClick?: () => void;
}) {
  const className = cn(
    "inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] leading-none outline-none transition-colors",
    onClick && !disabled
      ? "cursor-pointer focus-visible:ring-1 focus-visible:ring-brand-primary"
      : "cursor-default",
    disabled && "opacity-40",
    active && !accent
      ? "bg-brand-primary/20 text-brand-primary"
      : "bg-white/[.06] text-text-secondary hover:bg-white/[.11] hover:text-text-primary",
  );
  const glyph = (
    <span
      className={cn(
        "flex h-4 min-w-4 items-center justify-center rounded-sm px-0.5 font-mono text-[10px] font-semibold",
        active && !accent ? "bg-brand-primary/25 text-brand-primary" : "bg-white/20 text-text-primary",
      )}
      style={
        active && accent
          ? { color: accent, backgroundColor: `${accent}33` }
          : undefined
      }
    >
      {icon ?? shortcut}
    </span>
  );
  const inner = (
    <>
      {glyph}
      <span className="whitespace-nowrap">{label}</span>
    </>
  );
  if (!onClick) {
    return <span className={className}>{inner}</span>;
  }
  return (
    <button
      type="button"
      aria-label={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={active}
      disabled={disabled}
      className={className}
      onClick={onClick}
    >
      {inner}
    </button>
  );
}

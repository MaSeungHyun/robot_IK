import type { ReactNode } from "react";
import { cn } from "@/lib/style";

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-white/[0.06] bg-white/[0.028] px-2.5 py-2">
      <h3 className="mb-1 flex h-[22px] items-center gap-2 text-[10px] font-semibold tracking-[0.1em] text-brand-primary">
        <span>{title}</span>
        <span className="h-px min-w-0 flex-1 bg-brand-primary/[0.18]" aria-hidden />
      </h3>
      <div className="flex flex-col">{children}</div>
    </section>
  );
}

export function SettingsRow({
  label,
  info,
  hint,
  className,
  children,
}: {
  label: string;
  info?: ReactNode;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-0",
        hint ? "grid-rows-[34px_auto] pb-1" : "min-h-[34px]",
        "shadow-[0_-1px_0_rgba(255,255,255,0.06)] first:shadow-none",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-1 text-xs font-medium tracking-[-0.01em] text-text-primary">
        {label}
        {info}
      </div>
      {children}
      {hint ? <div className="col-span-2 text-[10px] leading-[1.4] text-text-secondary">{hint}</div> : null}
    </div>
  );
}

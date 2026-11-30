import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/style";

type InputProps = InputHTMLAttributes<HTMLInputElement>;

/** 공용 텍스트 입력 컴포넌트 (Button.tsx 의 보더·배경·포커스 규칙과 통일) */
export default function Input({ className = "", ...props }: InputProps) {
  return (
    <input
      {...props}
      className={cn(
        "h-10 w-full rounded-md border border-white/10 bg-white/5 px-3 text-sm text-text-primary placeholder:text-text-secondary/60 outline-none transition focus:border-brand-primary/70 focus:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-sky-300 disabled:opacity-40",
        className,
      )}
    />
  );
}

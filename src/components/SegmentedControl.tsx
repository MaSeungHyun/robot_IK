import { RadioGroup } from "radix-ui";
import { cn } from "@/lib/style";

/** 설정 패널 세그먼트·장면 조명 슬라이더 공통 너비. 칸을 균등하게 나눈다. */
export const SEGMENTED_WIDTH_CLASS = "w-[198px]";

type Props<T extends string> = {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onValueChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
};

/** 접근 가능한 세그먼트 컨트롤(라디오 그룹). 칸 너비는 균등하다. */
export default function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onValueChange,
  disabled = false,
  className,
}: Props<T>) {
  return (
    <RadioGroup.Root
      aria-label={label}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        const option = options.find((item) => item.value === next);
        if (option) onValueChange(option.value);
      }}
      className={cn(
        "inline-flex h-6 shrink-0 items-stretch overflow-hidden rounded border border-[#2c2e33] bg-[#141518] p-px",
        SEGMENTED_WIDTH_CLASS,
        disabled && "opacity-50",
        className,
      )}
    >
      {options.map((option) => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          title={option.label}
          className={cn(
            "flex min-w-0 flex-1 items-center justify-center rounded-[3px] px-1 text-[11px] font-medium tracking-[-0.02em] text-text-secondary outline-none",
            "hover:text-text-primary focus-visible:ring-1 focus-visible:ring-brand-primary",
            "data-[state=checked]:bg-brand-primary data-[state=checked]:font-semibold data-[state=checked]:text-slate-950 data-[state=checked]:shadow-[0_1px_2px_rgba(0,0,0,0.25)]",
            "disabled:cursor-not-allowed",
          )}
        >
          <span className="truncate">{option.label}</span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

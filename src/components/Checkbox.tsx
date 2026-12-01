import { Checkbox as RadixCheckbox } from "radix-ui";
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/style";

type Props = {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** 다중 선택 값이 섞였을 때. */
  indeterminate?: boolean;
  className?: string;
};

/** Radix 체크박스. Select와 같은 테두리·브랜드 토큰을 쓴다. */
export default function Checkbox({
  label,
  checked,
  onCheckedChange,
  disabled = false,
  indeterminate = false,
  className,
}: Props) {
  return (
    <RadixCheckbox.Root
      checked={indeterminate ? "indeterminate" : checked}
      disabled={disabled}
      onCheckedChange={(value) => onCheckedChange(value === true)}
      aria-label={label}
      className={cn(
        "inline-flex size-[15px] shrink-0 items-center justify-center rounded-[3px] border border-[#3a3d43] bg-[#141518] outline-none",
        "hover:border-[#4a4e55] focus-visible:border-brand-primary",
        "data-[state=checked]:border-brand-primary data-[state=checked]:bg-brand-primary",
        "data-[state=indeterminate]:border-brand-primary data-[state=indeterminate]:bg-brand-primary",
        "disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-[#3a3d43]",
        className,
      )}
    >
      <RadixCheckbox.Indicator>
        {indeterminate ? (
          <Minus size={10} strokeWidth={3} className="text-slate-950" />
        ) : (
          <Check size={10} strokeWidth={3} className="text-slate-950" />
        )}
      </RadixCheckbox.Indicator>
    </RadixCheckbox.Root>
  );
}

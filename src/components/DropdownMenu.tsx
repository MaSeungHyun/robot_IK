import { Fragment, type ReactNode } from "react";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";
import { cn } from "@/lib/style";

export type DropdownMenuItem = {
  label: string;
  description?: string;
  disabled?: boolean;
  /** 삭제처럼 되돌리기 어려운 항목. 빨간 글자로 표시하고 위에 구분선을 넣는다. */
  danger?: boolean;
  onSelect: () => void;
};

type Props = {
  trigger: ReactNode;
  items: readonly DropdownMenuItem[];
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
  sideOffset?: number;
  contentClassName?: string;
};

/** Flat compact dropdown menu shared across the app (inspector + add menus). */
export default function DropdownMenu({
  trigger,
  items,
  align = "start",
  side = "bottom",
  sideOffset = 4,
  contentClassName,
}: Props) {
  return (
    <DropdownMenuPrimitive.Root>
      <DropdownMenuPrimitive.Trigger asChild>{trigger}</DropdownMenuPrimitive.Trigger>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content
          align={align}
          side={side}
          sideOffset={sideOffset}
          className={cn(
            "z-50 min-w-40 overflow-hidden rounded-[3px] border border-white/10 bg-bg-primary py-1 shadow-lg outline-none",
            contentClassName,
          )}
        >
          {items.map((item) => (
            <Fragment key={item.label}>
            {item.danger ? <DropdownMenuPrimitive.Separator className="my-1 h-px bg-white/10" /> : null}
            <DropdownMenuPrimitive.Item
              disabled={item.disabled}
              onSelect={item.onSelect}
              className={cn(
                "flex cursor-pointer flex-col items-start px-2.5 py-1.5 text-left outline-none select-none",
                "data-[highlighted]:bg-white/10",
                "data-[disabled]:cursor-default data-[disabled]:opacity-40",
              )}
            >
              <span className={cn("text-xs", item.danger ? "text-fault" : "text-text-primary")}>{item.label}</span>
              {item.description ? (
                <span className="text-[10px] leading-snug text-text-secondary">
                  {item.description}
                </span>
              ) : null}
            </DropdownMenuPrimitive.Item>
            </Fragment>
          ))}
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  );
}

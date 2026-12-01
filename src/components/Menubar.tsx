import { Menubar as MenubarPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "@/lib/style";

export type AppMenubarItem =
  | { type: "separator" }
  | {
      type?: "item";
      label: string;
      /** Shortcut hint only; the app registers the key itself. */
      shortcut?: string;
      disabled?: boolean;
      onSelect: () => void;
    };

export type AppMenubarMenu = {
  label: string;
  items: AppMenubarItem[];
};

export type AppMenubarProps = {
  menus: AppMenubarMenu[];
  className?: string;
};

const triggerClass =
  "titlebar-no-drag flex h-6 cursor-default items-center rounded px-2 text-xs text-text-secondary outline-none select-none hover:bg-bg-primary hover:text-text-primary data-[highlighted]:bg-bg-primary data-[highlighted]:text-text-primary data-[state=open]:bg-bg-primary data-[state=open]:text-text-primary";

/** 타이틀바용 File / Edit / View / Help 메뉴. 트리거·드롭다운은 no-drag 영역이다. */
export default function Menubar({ menus, className }: AppMenubarProps) {
  return (
    <MenubarPrimitive.Root className={cn("titlebar-no-drag flex items-center gap-0.5", className)}>
      {menus.map((menu) => (
        <MenubarPrimitive.Menu key={menu.label}>
          <MenubarPrimitive.Trigger className={triggerClass}>{menu.label}</MenubarPrimitive.Trigger>
          <MenubarPrimitive.Portal>
            <MenubarPrimitive.Content
              align="start"
              sideOffset={4}
              className="titlebar-no-drag z-[700] min-w-48 overflow-hidden rounded-[6px] border border-white/10 bg-[var(--titlebar-bg)] p-1 shadow-lg"
            >
              {menu.items.map((item, index) =>
                item.type === "separator" ? (
                  <MenubarPrimitive.Separator key={index} className="my-1 h-px bg-white/10" />
                ) : (
                  <MenubarPrimitive.Item
                    key={item.label}
                    disabled={item.disabled}
                    onSelect={item.onSelect}
                    className={cn(
                      "titlebar-no-drag flex cursor-pointer items-center gap-4 rounded px-2 py-1 text-xs leading-tight text-text-secondary outline-none select-none",
                      "data-[highlighted]:bg-bg-primary data-[highlighted]:text-text-primary",
                      "data-[disabled]:cursor-default data-[disabled]:opacity-40",
                    )}
                  >
                    {item.label}
                    {item.shortcut ? <MenubarShortcut>{item.shortcut}</MenubarShortcut> : null}
                  </MenubarPrimitive.Item>
                ),
              )}
            </MenubarPrimitive.Content>
          </MenubarPrimitive.Portal>
        </MenubarPrimitive.Menu>
      ))}
    </MenubarPrimitive.Root>
  );
}

function MenubarShortcut({ children }: { children: ReactNode }) {
  return <span className="ml-auto text-[10px] tracking-wide text-offline">{children}</span>;
}

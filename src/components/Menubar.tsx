import { Menubar as MenubarPrimitive } from "radix-ui";
import { useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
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
    }
  | {
      type: "checkbox";
      label: string;
      /** Shortcut hint only; the app registers the key itself. */
      shortcut?: string;
      disabled?: boolean;
      /** Boolean or a getter read when the menu renders (including on open). */
      checked: boolean | (() => boolean);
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

const itemClass =
  "titlebar-no-drag flex w-full cursor-pointer items-center gap-4 rounded px-2 py-1 text-xs leading-tight text-text-secondary outline-none select-none data-[highlighted]:bg-bg-primary data-[highlighted]:text-text-primary data-[disabled]:cursor-default data-[disabled]:opacity-40";

function isChecked(value: boolean | (() => boolean)) {
  return typeof value === "function" ? value() : value;
}

/** 타이틀바용 File / Edit / View / Help 메뉴. 트리거·드롭다운은 no-drag 영역이다. */
export default function Menubar({ menus, className }: AppMenubarProps) {
  // Re-render when a menu opens so checkbox getters read the live store.
  const [, setOpenMenu] = useState("");
  return (
    <MenubarPrimitive.Root
      className={cn("titlebar-no-drag flex items-center gap-0.5", className)}
      onValueChange={setOpenMenu}
    >
      {menus.map((menu) => (
        <AppMenu key={menu.label} menu={menu} />
      ))}
    </MenubarPrimitive.Root>
  );
}

function AppMenu({ menu }: { menu: AppMenubarMenu }) {
  const reserveIndicator = menu.items.some((item) => item.type === "checkbox");

  return (
    <MenubarPrimitive.Menu>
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
            ) : item.type === "checkbox" ? (
              <MenubarPrimitive.CheckboxItem
                key={item.label}
                checked={isChecked(item.checked)}
                disabled={item.disabled}
                onSelect={item.onSelect}
                className={itemClass}
              >
                <MenuRow reserveIndicator indicator label={item.label} shortcut={item.shortcut} />
              </MenubarPrimitive.CheckboxItem>
            ) : (
              <MenubarPrimitive.Item
                key={item.label}
                disabled={item.disabled}
                onSelect={item.onSelect}
                className={itemClass}
              >
                <MenuRow reserveIndicator={reserveIndicator} label={item.label} shortcut={item.shortcut} />
              </MenubarPrimitive.Item>
            ),
          )}
        </MenubarPrimitive.Content>
      </MenubarPrimitive.Portal>
    </MenubarPrimitive.Menu>
  );
}

function MenuRow({
  reserveIndicator,
  indicator = false,
  label,
  shortcut,
}: {
  reserveIndicator: boolean;
  indicator?: boolean;
  label: string;
  shortcut?: string;
}) {
  return (
    <>
      <span className="flex min-w-0 flex-1 items-center gap-2">
        {reserveIndicator ? (
          <span className="flex size-3.5 shrink-0 items-center justify-center">
            {indicator ? (
              <MenubarPrimitive.ItemIndicator>
                <Icon icon="Check" className="size-3" />
              </MenubarPrimitive.ItemIndicator>
            ) : null}
          </span>
        ) : null}
        <span className="truncate">{label}</span>
      </span>
      {shortcut ? <MenubarShortcut>{shortcut}</MenubarShortcut> : null}
    </>
  );
}

function MenubarShortcut({ children }: { children: ReactNode }) {
  return <span className="ml-auto text-[10px] tracking-wide text-offline">{children}</span>;
}

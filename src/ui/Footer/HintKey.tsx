import Icon from "@/components/Icon";
import Keycap from "@/components/Keycap";

/** Footer keycap with an optional mouse-button icon. */
export default function HintKey({
  shortcut,
  mouse,
  label,
  active = false,
  accent,
}: {
  shortcut?: string;
  mouse?: "left" | "right";
  label: string;
  active?: boolean;
  accent?: string;
}) {
  return (
    <Keycap
      shortcut={shortcut}
      icon={
        mouse ? (
          <Icon icon={mouse === "left" ? "MouseLeft" : "MouseRight"} className="size-3.5" aria-hidden="true" />
        ) : undefined
      }
      label={label}
      active={active}
      accent={accent}
    />
  );
}

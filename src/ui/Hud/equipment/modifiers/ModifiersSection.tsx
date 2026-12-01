import { useEffect, useRef, useState } from "react";
import Button from "@/components/Button";
import Icon from "@/components/Icon";
import { arrayModifierFor, canAddArrayModifier } from "@/domain/layout/arrayGroup";
import type { SceneEquipment } from "@/types/layout";
import { useSceneStore } from "@/stores/useSceneStore";
import DetailSection from "@/ui/Hud/equipment/details/_components/DetailSection";
import ArrayModifierCard from "@/ui/Hud/equipment/modifiers/ArrayModifierCard";

const MODIFIER_TYPES = [
  { type: "array" as const, label: "배열", description: "Blender Array 처럼 개수와 오프셋으로 복사본을 만듭니다." },
];

/** 인스펙터 모디파이어 섹션. + 추가로 타입을 고르며, 지금은 Array 만 제공한다. */
export default function ModifiersSection({ object }: { object: SceneEquipment }) {
  const editing = useSceneStore((state) => state.editing);
  const hasArray = useSceneStore((state) => !!arrayModifierFor(object.id, state.objects, state.settings));
  const canAdd = useSceneStore((state) => canAddArrayModifier(state.settings[object.id]));
  const addModifier = useSceneStore((state) => state.addModifier);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (menu.current && !menu.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  return (
    <DetailSection title="모디파이어">
      <div className="relative" ref={menu}>
        <Button
          type="button"
          className="h-6 min-w-0 px-2 text-[11px]"
          disabled={!editing || !canAdd}
          title={!editing ? "편집 모드에서 추가할 수 있습니다" : canAdd ? "모디파이어 추가" : "이미 배열 모디파이어가 있거나, 다른 그룹의 멤버입니다"}
          onClick={() => setOpen((value) => !value)}
        >
          <Icon icon="Plus" size={12} className="size-3" />
          추가
        </Button>
        {open && canAdd && (
          <div role="menu" className="absolute z-20 mt-1 min-w-40 rounded-[3px] border border-white/10 bg-bg-primary py-1 shadow-lg">
            {MODIFIER_TYPES.map((entry) => (
              <button
                key={entry.type}
                type="button"
                role="menuitem"
                className="flex w-full flex-col items-start px-2.5 py-1.5 text-left hover:bg-white/10"
                onClick={() => {
                  addModifier(object.id, entry.type);
                  setOpen(false);
                  setCollapsed(false);
                }}
              >
                <span className="text-xs text-text-primary">{entry.label}</span>
                <span className="text-[10px] leading-snug text-text-secondary">{entry.description}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {hasArray && <ArrayModifierCard object={object} collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} />}
    </DetailSection>
  );
}

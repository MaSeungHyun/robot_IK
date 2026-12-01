import { useState } from "react";
import Button from "@/components/Button";
import DropdownMenu from "@/components/DropdownMenu";
import Icon from "@/components/Icon";
import { arrayModifierFor, canAddArrayModifier } from "@/domain/layout/arrayGroup";
import type { SceneEquipment } from "@/types/layout";
import { useSceneStore } from "@/stores/useSceneStore";
import DetailSection from "@/ui/Hud/equipment/details/_components/DetailSection";
import ArrayModifierCard from "@/ui/Hud/equipment/modifiers/ArrayModifierCard";

const MODIFIER_TYPES = [
  {
    type: "array" as const,
    label: "배열",
    description: "오프셋으로 복사본을 만듭니다.",
  },
];

/** 인스펙터 모디파이어 섹션. + 추가로 타입을 고르며, 지금은 Array 만 제공한다. */
export default function ModifiersSection({ object }: { object: SceneEquipment }) {
  const editing = useSceneStore((state) => state.editing);
  const hasArray = useSceneStore((state) =>
    !!arrayModifierFor(object.id, state.objects, state.settings),
  );
  const canAdd = useSceneStore((state) =>
    canAddArrayModifier(state.settings[object.id]),
  );
  const addModifier = useSceneStore((state) => state.addModifier);
  const [collapsed, setCollapsed] = useState(false);

  return (
    <DetailSection
      title="모디파이어"
      action={
        <DropdownMenu
          align="end"
          items={MODIFIER_TYPES.map((entry) => ({
            label: entry.label,
            description: entry.description,
            onSelect: () => {
              addModifier(object.id, entry.type);
              setCollapsed(false);
            },
          }))}
          trigger={
            <Button
              type="button"
              className="h-6 min-w-0 px-2 text-[11px] border-none bg-transparent"
              disabled={!editing || !canAdd}
              title={
                !editing
                  ? "편집 모드에서 추가할 수 있습니다"
                  : canAdd
                    ? "모디파이어 추가"
                    : "이미 배열 모디파이어가 있거나, 다른 그룹의 멤버입니다"
              }
            >
              <Icon icon="Plus" size={12} className="size-3" />
            </Button>
          }
        />
      }
    >
      {hasArray && (
        <ArrayModifierCard
          object={object}
          collapsed={collapsed}
          onToggle={() => setCollapsed((value) => !value)}
        />
      )}
    </DetailSection>
  );
}

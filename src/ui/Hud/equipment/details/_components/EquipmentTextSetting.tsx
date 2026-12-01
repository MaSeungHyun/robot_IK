import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import InfoTip from "@/components/InfoTip";
import Input from "@/components/Input";
import { ApplyAllButton } from "@/ui/Hud/object/BulkField";
import { applyToIds, bulkTargets } from "@/stores/actions/applyEquipmentSettings";
import { useSceneStore } from "@/stores/useSceneStore";
import type { EquipmentSettings } from "@/types/layout";
import { displayArrayLineLabel } from "@/domain/layout/arrayGroup";
import { TEXT_INFO } from "@/ui/Hud/equipment/details/_components/settingInfo";
import { DETAIL_INPUT_CLASS_NAME } from "@/ui/Hud/equipment/details/styles";

type TextField = "lineLabel";

type Props = {
  id: string;
  field: TextField;
  label: string;
  placeholder?: string;
  maxLength?: number;
};

/** Text setting with "혼합" multi-edit and a per-field "일괄 적용" button. Commits on blur/Enter. */
export default function EquipmentTextSetting({ id, field, label, placeholder, maxLength = 32 }: Props) {
  const ids = useSceneStore(useShallow((state) => bulkTargets(state, id)));
  const kind = useSceneStore((state) => state.objects.find((o) => o.id === id)?.kind);
  const joined = useSceneStore((state) => ids.map((target) => (field === "lineLabel" ? displayArrayLineLabel(target, state.objects, state.settings) : (state.settings[target]?.[field] ?? ""))).join("\u0001"));
  const list = joined.split("\u0001");
  const value = list[list.length - 1] ?? "";
  const mixed = list.some((entry) => entry !== value);
  const [draft, setDraft] = useState<string | null>(null);
  if (!kind) return null;

  const commit = () => {
    if (draft === null) return;
    const next = draft.trim();
    setDraft(null);
    if (!mixed && next === value) return;
    applyToIds(ids, () => ({ [field]: next } as Partial<EquipmentSettings>));
  };

  return (
    <div className="flex items-end gap-1">
      <label className="flex min-w-0 flex-1 justify-between text-xs text-text-secondary">
        <div className="min-w-24 flex items-center overflow-hidden text-ellipsis whitespace-nowrap">
          <span className="overflow-hidden text-ellipsis">{label}</span>
          {TEXT_INFO[field] && <InfoTip text={TEXT_INFO[field]} label={label + " 설명"} />}
        </div>
        <Input
          aria-label={label}
          value={draft ?? (mixed ? "" : value)}
          placeholder={mixed ? "혼합" : placeholder}
          maxLength={maxLength}
          className={DETAIL_INPUT_CLASS_NAME + " max-w-40"}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              commit();
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              event.stopPropagation();
              setDraft(null);
              event.currentTarget.blur();
            }
          }}
        />
      </label>
      <ApplyAllButton kind={kind} patch={() => ({ [field]: value } as Partial<EquipmentSettings>)} />
    </div>
  );
}

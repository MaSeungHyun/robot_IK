import { useMemo } from "react";
import Button from "@/components/Button";
import Icon from "@/components/Icon";
import InfoTip from "@/components/InfoTip";
import NumberField from "@/components/NumberField";
import {
  arrayGroupParamsFor,
  arrayModifierFor,
  hasLineLabelCapability,
  isArrayGroupSelected,
  type ArrayGroupParams,
} from "@/domain/layout/arrayGroup";
import type { ArrayOffsetVec, SceneEquipment } from "@/types/layout";
import { selectedIds, useSceneStore } from "@/stores/useSceneStore";
import SettingRow from "@/ui/Hud/equipment/details/_components/SettingRow";
import { DETAIL_INPUT_CLASS_NAME } from "@/ui/Hud/equipment/details/styles";
import OffsetAxes from "@/ui/Hud/equipment/modifiers/OffsetAxes";

/** 선택된 장비의 배열 모디파이어 카드. 사용 토글은 복사본을 비파괴적으로 숨기거나 복구한다. */
export default function ArrayModifierCard({
  object,
  collapsed,
  onToggle,
}: {
  object: SceneEquipment;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const editing = useSceneStore((state) => state.editing);
  const settings = useSceneStore((state) => state.settings[object.id]);
  const objects = useSceneStore((state) => state.objects);
  const allSettings = useSceneStore((state) => state.settings);
  const applyArray = useSceneStore((state) => state.applyArray);
  const applyModifier = useSceneStore((state) => state.applyModifier);
  const removeModifier = useSceneStore((state) => state.removeModifier);
  const groupSelected = useSceneStore((state) => isArrayGroupSelected(state, selectedIds));
  // arrayGroupParamsFor / paramsFromModifier always return a new object, so they must
  // not be used as useSyncExternalStore snapshots.
  const modifier = useMemo(() => arrayModifierFor(object.id, objects, allSettings), [object.id, objects, allSettings]);
  const params = useMemo(() => arrayGroupParamsFor(object.id, objects, allSettings), [object.id, objects, allSettings]);
  const grouped = (modifier?.count ?? 1) >= 2;
  const skipCount = modifier?.skipped?.length ?? 0;
  const showLabel = hasLineLabelCapability(settings) || hasLineLabelCapability(modifier ? settings : undefined);
  const apply = (patch: Partial<Omit<ArrayGroupParams, "relative" | "constant">> & { relative?: Partial<ArrayOffsetVec>; constant?: Partial<ArrayOffsetVec>; enabled?: boolean }) => {
    if (!editing) return;
    applyArray(object.id, patch);
  };
  return (
    <div className="mt-2 rounded-[3px] border border-white/10 px-2 py-1.5">
      <div className="flex items-center gap-1">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-1 text-left text-xs font-semibold text-text-primary outline-none focus-visible:ring-1 focus-visible:ring-brand-primary" onClick={onToggle}>
          <Icon icon="ChevronDown" size={12} className={"size-3 text-text-secondary transition-transform" + (collapsed ? " -rotate-90" : "")} />
          배열
        </button>
        <label className="flex items-center gap-1 text-[11px] text-text-secondary">
          <input type="checkbox" checked={modifier?.enabled !== false} disabled={!editing} onChange={(event) => apply({ enabled: event.currentTarget.checked })} />
          사용
        </label>
        <button type="button" className="grid size-5 place-items-center rounded-[3px] text-text-secondary hover:bg-white/10 hover:text-text-primary disabled:opacity-40" disabled={!editing} title="모디파이어 제거 (복사본 삭제)" onClick={() => removeModifier(object.id)} aria-label="모디파이어 제거">
          <Icon icon="X" size={12} className="size-3" />
        </button>
      </div>
      {!collapsed && (
        <div className="mt-1.5">
          {grouped && (
            <p className="mb-2 text-[11px] leading-relaxed text-text-secondary">
              {groupSelected
                ? "그룹이 선택되어 있습니다. 멤버를 다시 클릭하면 개별 선택됩니다."
                : "개별 선택입니다. 빈 곳이나 다른 장비를 클릭하면 선택이 해제됩니다."}
              {skipCount ? " 비어 있는 슬롯 " + skipCount + "개는 개수를 줄이기 전까지 건너뜁니다." : ""}
            </p>
          )}
          <SettingRow>
            <NumberField label="개수 (Fixed Count)" info="Blender Array 의 Fit Type: Fixed Count 입니다. 원본을 포함한 개수이며, 2 이상이면 그룹으로 묶입니다." value={params.count} integer min={1} max={50} disabled={!editing} className="min-w-0 flex-1" inputClassName={DETAIL_INPUT_CLASS_NAME} onCommit={(count) => apply({ count })} />
          </SettingRow>
          <SettingRow className="items-center">
            <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-text-secondary">
              <input type="checkbox" checked={params.relativeOffset} disabled={!editing} onChange={(event) => apply({ relativeOffset: event.currentTarget.checked })} />
              상대 오프셋
              <InfoTip text="Blender Relative Offset. 켜면 오브젝트 바운딩 크기(X=폭, Y=높이, Z=길이)의 배수만큼 이동합니다. 음수는 반대 방향입니다. 상수 오프셋과 더해집니다." label="상대 오프셋 설명" />
            </label>
          </SettingRow>
          {params.relativeOffset && <OffsetAxes label="상대" values={params.relative} min={-20} max={20} disabled={!editing} onCommit={(relative) => apply({ relative })} />}
          <SettingRow className="items-center">
            <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-text-secondary">
              <input type="checkbox" checked={params.constantOffset} disabled={!editing} onChange={(event) => apply({ constantOffset: event.currentTarget.checked })} />
              상수 오프셋
              <InfoTip text="Blender Constant Offset. 켜면 로컬 X/Y/Z 로 지정한 거리(m)만큼 이동합니다. 음수는 반대 방향입니다. 상대 오프셋과 더해집니다." label="상수 오프셋 설명" />
            </label>
          </SettingRow>
          {params.constantOffset && <OffsetAxes label="상수" values={params.constant} unit="m" min={-50} max={50} disabled={!editing} onCommit={(constant) => apply({ constant })} />}
          {showLabel && (
            <SettingRow className="items-center">
              <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-text-secondary">
                <input type="checkbox" checked={params.incrementLabel} disabled={!editing} onChange={(event) => apply({ incrementLabel: event.currentTarget.checked })} />
                라인 라벨 자동 증가
                <InfoTip text="기본으로 켜져 있습니다. 원점 라벨이 A면 A,B,C…, 1이면 1,2,3…, L1이면 L2,L3… 순으로 붙습니다. 끄면 모든 멤버가 같은 라벨을 씁니다." label="라인 라벨 자동 증가 설명" />
              </label>
            </SettingRow>
          )}
          {grouped && (
            <SettingRow>
              <Button className="mt-2 min-w-0 flex-1" disabled={!editing} title={editing ? undefined : "편집 모드에서 적용할 수 있습니다"} onClick={() => applyModifier(object.id)}>
                적용
              </Button>
            </SettingRow>
          )}
        </div>
      )}
    </div>
  );
}

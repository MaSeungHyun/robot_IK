import { useMemo } from "react";
import Checkbox from "@/components/Checkbox";
import Icon from "@/components/Icon";
import InfoTip from "@/components/InfoTip";
import NumberField from "@/components/NumberField";
import {
  arrayGroupMembers,
  arrayGroupParamsFor,
  arrayModifierFor,
  hasLineLabelCapability,
  isArrayGroupSelected,
  type ArrayGroupPatch,
} from "@/domain/layout/arrayGroup";
import { selectedIds, useSceneStore } from "@/stores/useSceneStore";
import SettingRow from "@/ui/Hud/equipment/details/_components/SettingRow";
import { DETAIL_INPUT_CLASS_NAME } from "@/ui/Hud/equipment/details/styles";
import OffsetAxes from "@/ui/Hud/equipment/modifiers/OffsetAxes";
import type { SceneEquipment } from "@/types/layout";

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
  const selected = useSceneStore((state) => state.selected);
  const applyArray = useSceneStore((state) => state.applyArray);
  const removeModifier = useSceneStore((state) => state.removeModifier);
  const select = useSceneStore((state) => state.select);
  const groupSelected = useSceneStore((state) => isArrayGroupSelected(state, selectedIds));
  // arrayGroupParamsFor / paramsFromModifier always return a new object, so they must
  // not be used as useSyncExternalStore snapshots.
  const modifier = useMemo(() => arrayModifierFor(object.id, objects, allSettings), [object.id, objects, allSettings]);
  const params = useMemo(() => arrayGroupParamsFor(object.id, objects, allSettings), [object.id, objects, allSettings]);
  const members = useMemo(() => {
    if (!modifier) return [];
    return arrayGroupMembers(objects, allSettings, modifier.id);
  }, [modifier, objects, allSettings]);
  const grouped = (modifier?.count ?? 1) >= 2;
  const skipped = useMemo(() => new Set(modifier?.skipped ?? []), [modifier?.skipped]);
  const showLabel = hasLineLabelCapability(settings) || hasLineLabelCapability(modifier ? settings : undefined);

  const apply = (patch: ArrayGroupPatch) => {
    if (!editing) return;
    applyArray(object.id, patch);
  };

  const toggleSkipped = (index: number) => {
    if (!editing || index <= 0) return;
    const next = new Set(skipped);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    apply({ skipped: [...next].sort((a, b) => a - b) });
  };

  return (
    <div className="mt-2 rounded-[3px] border border-white/10 px-2 py-1.5">
      <div className="flex items-center gap-1">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-1 text-left text-xs font-semibold text-text-primary outline-none focus-visible:ring-1 focus-visible:ring-brand-primary" onClick={onToggle}>
          <Icon icon="ChevronDown" size={12} className={"size-3 text-text-secondary transition-transform" + (collapsed ? " -rotate-90" : "")} />
          배열
        </button>
        <label className="flex items-center gap-1 text-[11px] text-text-secondary">
          <Checkbox label="사용" checked={modifier?.enabled !== false} disabled={!editing} onCheckedChange={(checked) => apply({ enabled: checked })} />
          사용
        </label>
        <button type="button" className="grid size-5 place-items-center rounded-[3px] text-text-secondary hover:bg-white/10 hover:text-text-primary disabled:opacity-40" disabled={!editing} title="모디파이어 제거 (복사본 삭제)" onClick={() => removeModifier(object.id)} aria-label="모디파이어 제거">
          <Icon icon="X" size={12} className="size-3" />
        </button>
      </div>
      {!collapsed && (
        <div className="mt-1.5 space-y-1">
          {grouped && (
            <p className="truncate text-[10px] leading-tight text-text-secondary" title={groupSelected ? "그룹이 선택되어 있습니다. 멤버를 다시 클릭하면 개별 선택됩니다." : "개별 선택입니다. 빈 곳이나 다른 장비를 클릭하면 선택이 해제됩니다."}>
              {groupSelected ? "그룹 선택" : "개별 선택"}
              {skipped.size ? ` · 빈 슬롯 ${skipped.size}` : ""}
            </p>
          )}
          <SettingRow trailing={null}>
            <NumberField
              label="개수"
              info="Blender Array 의 Fit Type: Fixed Count 입니다. 원본을 포함한 개수이며, 2 이상이면 그룹으로 묶입니다."
              value={params.count}
              integer
              min={1}
              max={50}
              disabled={!editing}
              className="min-w-0 flex-1"
              inputClassName={DETAIL_INPUT_CLASS_NAME}
              onCommit={(count) => apply({ count })}
            />
          </SettingRow>
          <label className="flex min-w-0 items-center gap-1.5 text-[11px] text-text-secondary">
            <Checkbox label="상대 오프셋" checked={params.relativeOffset} disabled={!editing} onCheckedChange={(checked) => apply({ relativeOffset: checked })} />
            상대 오프셋
            <InfoTip text="Blender Relative Offset. 켜면 오브젝트 바운딩 크기(X=폭, Y=높이, Z=길이)의 배수만큼 이동합니다. 음수는 반대 방향입니다. 상수 오프셋과 더해집니다." label="상대 오프셋 설명" />
          </label>
          {params.relativeOffset && (
            <OffsetAxes values={params.relative} min={-20} max={20} disabled={!editing} onCommit={(relative) => apply({ relative })} />
          )}
          <label className="flex min-w-0 items-center gap-1.5 text-[11px] text-text-secondary">
            <Checkbox label="상수 오프셋" checked={params.constantOffset} disabled={!editing} onCheckedChange={(checked) => apply({ constantOffset: checked })} />
            상수 오프셋
            <InfoTip text="Blender Constant Offset. 켜면 로컬 X/Y/Z 로 지정한 거리(m)만큼 이동합니다. 음수는 반대 방향입니다. 상대 오프셋과 더해집니다." label="상수 오프셋 설명" />
          </label>
          {params.constantOffset && (
            <OffsetAxes values={params.constant} unit="m" min={-50} max={50} disabled={!editing} onCommit={(constant) => apply({ constant })} />
          )}
          {showLabel && (
            <label className="flex min-w-0 items-center gap-1.5 text-[11px] text-text-secondary">
              <Checkbox label="라인 라벨 자동 증가" checked={params.incrementLabel} disabled={!editing} onCheckedChange={(checked) => apply({ incrementLabel: checked })} />
              라인 라벨 자동 증가
              <InfoTip text="기본으로 켜져 있습니다. 원점 라벨이 A면 A,B,C…, 1이면 1,2,3…, L1이면 L2,L3… 순으로 붙입니다. 끄면 모든 멤버가 같은 라벨을 씁니다." label="라인 라벨 자동 증가 설명" />
            </label>
          )}
          {grouped && (
            <ul className="mt-1 max-h-40 overflow-y-auto rounded-[3px] border border-white/10" aria-label="배열 멤버">
              {Array.from({ length: params.count }, (_, index) => {
                const member = members.find((entry) => entry.group.index === index);
                const empty = skipped.has(index) || !member;
                const active = !!member && selected === member.object.id;
                const label = index === 0 ? "원본" : empty ? "빈 슬롯" : member.object.name;
                return (
                  <li key={index} className={"flex items-center gap-1 border-b border-white/5 px-1.5 py-0.5 last:border-b-0" + (active ? " bg-white/10" : "")}>
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] outline-none focus-visible:ring-1 focus-visible:ring-brand-primary disabled:opacity-40"
                      disabled={empty}
                      title={empty ? "빈 슬롯입니다. 오른쪽 버튼으로 복구할 수 있습니다." : "이 멤버 선택"}
                      onClick={() => member && select(member.object.id)}
                    >
                      <span className="w-4 shrink-0 tabular-nums text-text-secondary">{index + 1}</span>
                      <span className={"min-w-0 truncate " + (empty ? "text-text-secondary" : "text-text-primary")}>{label}</span>
                    </button>
                    {index > 0 && (
                      <button
                        type="button"
                        className="grid size-5 shrink-0 place-items-center rounded-[3px] text-text-secondary hover:bg-white/10 hover:text-text-primary disabled:opacity-40"
                        disabled={!editing}
                        title={empty ? "슬롯 복구" : "슬롯 비우기"}
                        aria-label={empty ? "슬롯 복구" : "슬롯 비우기"}
                        onClick={() => toggleSkipped(index)}
                      >
                        <Icon icon={empty ? "Plus" : "X"} size={11} className="size-2.5" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import Button from "@/components/Button";
import Checkbox from "@/components/Checkbox";
import NumberField from "@/components/NumberField";
import Select from "@/components/Select";
import { arrayGroupParams, isArrayGroupSelected } from "@/domain/layout/arrayGroup";
import type { ArrayAxis } from "@/domain/layout/arrayPlacement";
import { selectedIds, useSceneStore } from "@/stores/useSceneStore";
import type { SceneEquipment } from "@/types/layout";
import DetailSection from "@/ui/Hud/equipment/details/_components/DetailSection";

const AXES = [
  { value: "z", label: "세로 (랙 길이 방향, 로컬 Z)" },
  { value: "x", label: "가로 (적재면 방향, 로컬 X)" },
] as const;

/** 배열 그룹: 개수/간격/방향을 확정하면 바로 멤버가 늘거나 줄고 재배치된다 (Undo 1건). */
export default function RackArraySection({ object }: { object: SceneEquipment }) {
  const editing = useSceneStore((state) => state.editing);
  const settings = useSceneStore((state) => state.settings[object.id]);
  const applyRackArray = useSceneStore((state) => state.applyRackArray);
  const ungroupArray = useSceneStore((state) => state.ungroupArray);
  const grouped = !!settings?.arrayGroup;
  const groupSelected = useSceneStore((state) => isArrayGroupSelected(state, selectedIds));
  const stored = arrayGroupParams(settings);
  const [draft, setDraft] = useState(stored);
  const wasGrouped = useRef(grouped);
  useEffect(() => {
    if (wasGrouped.current && !grouped) setDraft({ ...stored, count: 1 });
    wasGrouped.current = grouped;
  }, [grouped, stored]);
  const params = grouped ? stored : { ...draft, count: stored.count };
  const asrs = settings?.rackType === "asrs";
  const skipCount = settings?.arrayGroup?.skipped?.length ?? 0;
  const apply = (patch: Partial<{ count: number; gap: number; axis: ArrayAxis; incrementLabel: boolean }>) => {
    if (!editing) return;
    if (grouped) {
      applyRackArray(object.id, patch);
      return;
    }
    const next = { ...draft, count: 1, ...patch };
    setDraft(next);
    if ((next.count ?? 1) >= 2) applyRackArray(object.id, next);
  };
  return (
    <DetailSection title="배열 그룹">
      {grouped && (
        <p className="mb-2 text-[11px] leading-relaxed text-text-secondary">
          {groupSelected
            ? "그룹이 선택되어 있습니다. 멤버를 다시 클릭하면 개별 선택됩니다."
            : "이 랙은 배열 그룹의 개별 선택입니다. 빈 곳이나 다른 장비를 클릭하면 선택이 해제됩니다."}
          {skipCount ? ` 비어 있는 슬롯 ${skipCount}개는 개수를 줄이기 전까지 건너뜁니다.` : ""}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 text-xs text-text-secondary">
        <label className="block">개수 (이 랙 포함)<NumberField label="배열 개수" value={params.count} integer min={1} max={50} disabled={!editing} onCommit={(count) => apply({ count })} /></label>
        <label className="block">간격 (랙 사이 빈 간격)<NumberField label="배열 간격" value={params.gap} unit="m" decimals={2} disabled={!editing} onCommit={(gap) => apply({ gap })} /></label>
      </div>
      <div className="mt-2 text-xs text-text-secondary">
        <p className="mb-1">방향</p>
        <Select label="배열 방향" value={params.axis} options={AXES} disabled={!editing} onValueChange={(axis) => apply({ axis })} />
      </div>
      {asrs && (
        <label className="mt-2 flex items-center gap-2 text-xs text-text-secondary">
          <Checkbox label="라인 라벨 자동 증가" checked={params.incrementLabel} disabled={!editing} onCheckedChange={(incrementLabel) => apply({ incrementLabel })} />
          라인 라벨 자동 증가 (A→B→C, 1→2→3)
        </label>
      )}
      {grouped && (
        <Button className="mt-2 w-full" disabled={!editing} title={editing ? undefined : "편집 모드에서 해제할 수 있습니다"} onClick={() => ungroupArray(object.id)}>
          그룹 해제
        </Button>
      )}
    </DetailSection>
  );
}

import NumberField from "@/components/NumberField";
import type { ArrayOffsetVec } from "@/types/layout";
import { DETAIL_INPUT_CLASS_NAME } from "@/ui/Hud/equipment/details/styles";

const AXES = ["x", "y", "z"] as const;

/** 배열 모디파이어의 상대/상수 오프셋 XYZ — 한 줄 조밀 입력. */
export default function OffsetAxes({
  values,
  unit,
  min,
  max,
  disabled,
  onCommit,
}: {
  values: ArrayOffsetVec;
  unit?: string;
  min: number;
  max: number;
  disabled: boolean;
  onCommit: (patch: Partial<ArrayOffsetVec>) => void;
}) {
  return (
    <div className="mb-1 grid grid-cols-3 gap-1 pl-4">
      {AXES.map((axis) => (
        <NumberField
          key={axis}
          dense
          label={axis.toUpperCase()}
          value={values[axis]}
          unit={unit}
          min={min}
          max={max}
          decimals={2}
          disabled={disabled}
          className="min-w-0"
          inputClassName={DETAIL_INPUT_CLASS_NAME}
          onCommit={(value) => onCommit({ [axis]: value })}
        />
      ))}
    </div>
  );
}

import NumberField from "@/components/NumberField";
import type { ArrayOffsetVec } from "@/types/layout";
import SettingRow from "@/ui/Hud/equipment/details/_components/SettingRow";
import { DETAIL_INPUT_CLASS_NAME } from "@/ui/Hud/equipment/details/styles";

const AXES = ["x", "y", "z"] as const;

/** 배열 모디파이어의 상대/상수 오프셋 XYZ 입력. */
export default function OffsetAxes({
  label,
  values,
  unit,
  min,
  max,
  disabled,
  onCommit,
}: {
  label: string;
  values: ArrayOffsetVec;
  unit?: string;
  min: number;
  max: number;
  disabled: boolean;
  onCommit: (patch: Partial<ArrayOffsetVec>) => void;
}) {
  return (
    <>
      {AXES.map((axis) => (
        <SettingRow key={label + axis}>
          <NumberField
            label={label + " " + axis.toUpperCase()}
            value={values[axis]}
            unit={unit}
            min={min}
            max={max}
            decimals={2}
            disabled={disabled}
            className="min-w-0 flex-1"
            inputClassName={DETAIL_INPUT_CLASS_NAME}
            onCommit={(value) => onCommit({ [axis]: value })}
          />
        </SettingRow>
      ))}
    </>
  );
}

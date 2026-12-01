import type { ReactNode } from "react";
import type { SceneEquipment } from "@/types/layout";
import {
  PROPERTY_INPUT_CLASS,
  PROPERTY_ROW,
  PROPERTY_ROW_LABEL,
} from "@/ui/Hud/object/objectPropertyStyles";

/** Scene pose is planar (x, z, yaw); the other axes are shown fixed. */
const AXIS_BAR = { x: "bg-axis-x", y: "bg-axis-y", z: "bg-axis-z" } as const;

/** 위치·회전·스케일 입력. 스케일과 Y/고정 축은 표시만 한다. */
export default function ObjectTransformFields({
  object,
  editing,
  onPoseChange,
}: {
  object: SceneEquipment;
  editing: boolean;
  onPoseChange: (patch: Partial<Pick<SceneEquipment, "x" | "z" | "yaw">>) => void;
}) {
  const input = PROPERTY_INPUT_CLASS;
  const axisField = (
    axis: "x" | "y" | "z",
    key: string,
    field: ReactNode,
  ) => (
    <span key={key} className="relative block min-w-0">
      <span
        aria-hidden
        className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[3px] rounded-full ${AXIS_BAR[axis]}`}
      />
      {field}
    </span>
  );
  const fixed = (value: number, axis: "x" | "y" | "z", group: string) =>
    axisField(
      axis,
      axis,
      <input
        aria-label={`${group} ${axis}`}
        className={`${input} pl-3`}
        value={value}
        disabled
        readOnly
      />,
    );
  const pose = (axis: "x" | "z" | "yaw", label: string) =>
    axisField(
      axis === "yaw" ? "y" : axis,
      label,
      <input
        aria-label={label}
        type="number"
        disabled={!editing}
        step={axis === "yaw" ? 15 : 0.1}
        value={Number(
          (axis === "yaw" ? (object.yaw * 180) / Math.PI : object[axis]).toFixed(2),
        )}
        onChange={(e) => {
          const value = e.currentTarget.valueAsNumber;
          if (Number.isFinite(value))
            onPoseChange({
              [axis]: axis === "yaw" ? (value * Math.PI) / 180 : value,
            });
        }}
        className={`${input} pl-3`}
      />,
    );

  return (
    <div className="mt-3 flex flex-col gap-2">
      {(
        [
          [
            "position",
            [
              pose("x", "position x"),
              fixed(0, "y", "position"),
              pose("z", "position z"),
            ],
          ],
          [
            "rotation",
            [
              fixed(0, "x", "rotation"),
              pose("yaw", "rotation y °"),
              fixed(0, "z", "rotation"),
            ],
          ],
          [
            "scale",
            [
              fixed(1, "x", "scale"),
              fixed(1, "y", "scale"),
              fixed(1, "z", "scale"),
            ],
          ],
        ] as const
      ).map(([label, fields]) => (
        <div key={label} className={PROPERTY_ROW}>
          <span className={PROPERTY_ROW_LABEL}>{label}</span>
          <div className="grid grid-cols-3 gap-1">{fields}</div>
        </div>
      ))}
    </div>
  );
}

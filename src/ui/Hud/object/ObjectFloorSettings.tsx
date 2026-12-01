import InfoTip from "@/components/InfoTip";
import { FLOOR_CONFIG } from "@/constants/simulatorLayout";
import type { FloorSize, SceneEquipment } from "@/types/layout";
import {
  PROPERTY_INPUT_CLASS,
  PROPERTY_ROW,
  PROPERTY_ROW_LABEL,
} from "@/ui/Hud/object/objectPropertyStyles";

/** 바닥/벽 오브젝트의 너비·깊이·벽 높이. */
export default function ObjectFloorSettings({
  object,
  editing,
  onChange,
}: {
  object: SceneEquipment;
  editing: boolean;
  onChange: (patch: Partial<FloorSize>) => void;
}) {
  if (object.kind !== "floor" || !object.floor) return null;
  return (
    <section className="mt-5 border-t border-white/10 pt-4">
      <h3 className="mb-3 flex items-center text-xs text-text-primary">
        바닥 / 벽
        <InfoTip
          label="바닥 / 벽 설명"
          text="벽 높이 0 = 바닥만. 벽을 올리면 기둥과 천장 트러스가 함께 생성됩니다. 위에서 보면 천장이 숨겨지고, 내부 시점에서는 표시됩니다."
        />
      </h3>
      <div className="flex flex-col gap-2">
        {(
          [
            ["width", "너비", 1],
            ["depth", "깊이", 1],
            ["wallHeight", "높이", FLOOR_CONFIG.wallStep],
          ] as const
        ).map(([key, label, step]) => (
          <label key={key} className={PROPERTY_ROW}>
            <span className={PROPERTY_ROW_LABEL}>{label}</span>
            <input
              aria-label={`바닥 ${label}`}
              className={PROPERTY_INPUT_CLASS}
              type="number"
              disabled={!editing}
              min={key === "wallHeight" ? 0 : 1}
              max={
                key === "wallHeight"
                  ? FLOOR_CONFIG.maxWallHeight
                  : FLOOR_CONFIG.maxSize
              }
              step={step}
              value={object.floor![key]}
              onChange={(e) => {
                const value = e.currentTarget.valueAsNumber;
                if (Number.isFinite(value)) onChange({ [key]: value });
              }}
            />
          </label>
        ))}
      </div>
    </section>
  );
}

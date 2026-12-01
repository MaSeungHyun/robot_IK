import { useShallow } from "zustand/react/shallow";
import {
  EQUIPMENT_NAMES,
  selectedIds,
  useSceneStore,
} from "@/stores/useSceneStore";
import { useHudStore } from "@/stores/useHudStore";
import { applyToIds } from "@/stores/actions/applyEquipmentSettings";
import Select from "@/components/Select";
import Panel from "@/ui/Hud/_components/Panel";
import EquipmentDetails from "@/ui/Hud/equipment/details/EquipmentDetails";
import { SettingsOnlyContext } from "@/ui/Hud/equipment/details/_components/playLockState";
import LinkSection from "@/ui/Hud/equipment/details/_components/LinkSection";
import ModifiersSection from "@/ui/Hud/equipment/modifiers/ModifiersSection";
import { LINKABLE_KINDS } from "@/types/links";
import type { ObjectPropertiesTab } from "@/types/hud";
import ObjectFloorSettings from "@/ui/Hud/object/ObjectFloorSettings";
import ObjectPropertiesTabs from "@/ui/Hud/object/ObjectPropertiesTabs";
import ObjectTransformFields from "@/ui/Hud/object/ObjectTransformFields";

export default function ObjectPropertiesPanel({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const state = useSceneStore(
    useShallow((state) => ({
      objects: state.objects,
      selected: state.selected,
      settings: state.settings,
      editing: state.editing,
      select: state.select,
      updatePose: state.updatePose,
      updateFloor: state.updateFloor,
      selection: state.selection,
    })),
  );
  const propertiesTab = useHudStore((store) => store.objectPropertiesTab);
  const setObjectPropertiesTab = useHudStore((store) => store.setObjectPropertiesTab);

  const object = state.objects.find((o) => o.id === state.selected);

  if (!object) return null;

  const settings = state.settings[object.id];
  // Multi-select: same kind → every field edits all of them; mixed kinds → only the common "작동 활성화".
  const ids = selectedIds({
    objects: state.objects,
    selected: object.id,
    selection: state.selection,
  });
  const multi = ids.length > 1;
  const kinds = new Set(
    ids.map((id) => state.objects.find((o) => o.id === id)?.kind),
  );
  const mixedKinds = kinds.size > 1;
  const enabledValues = ids.map((id) => state.settings[id]?.enabled);
  const enabledMixed = enabledValues.some(
    (value) => value !== settings.enabled,
  );
  const linkable = LINKABLE_KINDS.has(object.kind);
  const tabAvailable = (tab: ObjectPropertiesTab) => {
    if (tab === "link") return linkable && !mixedKinds;
    if (tab === "modifier") return !mixedKinds;
    return true;
  };
  const activeTab = tabAvailable(propertiesTab) ? propertiesTab : "settings";

  return (
    <Panel
      aria-label="오브젝트 속성"
      embedded={embedded}
      className={embedded ? undefined : "h-full min-h-0 flex-1 overflow-hidden"}
    >
      {!embedded && (
        <div className="mb-2 flex shrink-0 items-center justify-between">
          <h2 className="text-sm font-semibold">오브젝트 속성</h2>
          <button
            aria-label="속성 패널 닫기"
            onClick={() => state.select(null)}
            className="text-text-secondary"
          >
            ×
          </button>
        </div>
      )}
      <ObjectPropertiesTabs
        activeTab={activeTab}
        linkable={linkable}
        mixedKinds={mixedKinds}
        onChange={setObjectPropertiesTab}
      />
      {/* Header stays fixed; only the property body scrolls. */}
      <div
        className={
          embedded
            ? undefined
            : "flex min-h-0 flex-auto flex-col overflow-y-auto -mr-4 pr-2.5 [scrollbar-gutter:stable] scrollbar-thin"
        }
      >
        {activeTab === "settings" && (
          <>
            <Select
              label="선택한 오브젝트"
              value={object.id}
              options={state.objects.map((o) => ({ value: o.id, label: o.name }))}
              onValueChange={state.select}
            />

            {multi && (
              <div className="mt-2 rounded-[3px] border border-white/10 bg-bg-primary px-2 py-1.5 text-[11px] text-text-secondary">
                <span className="text-text-primary">{ids.length}개 선택됨</span>
                {mixedKinds
                  ? ` · ${[...kinds].map((kind) => (kind ? EQUIPMENT_NAMES[kind] : "")).join(", ")} 혼합: 공통 설정만 표시`
                  : ` · ${EQUIPMENT_NAMES[object.kind]} 일괄 편집`}
                <span className="mt-0.5 block">
                  위치·회전은 활성 오브젝트({object.name}) 기준
                </span>
              </div>
            )}
            <ObjectTransformFields
              object={object}
              editing={state.editing}
              onPoseChange={(patch) => state.updatePose(object.id, patch)}
            />
            {!multi && (
              <ObjectFloorSettings
                object={object}
                editing={state.editing}
                onChange={(patch) => state.updateFloor(object.id, patch)}
              />
            )}
            {!mixedKinds && (
              <section className="mt-5 border-t border-white/10 pt-4">
                {/* Same settings components as the Play details panel (live vs. "정지 후 변경 가능"). */}
                <SettingsOnlyContext.Provider value>
                  <EquipmentDetails object={object} />
                </SettingsOnlyContext.Provider>
              </section>
            )}
            {mixedKinds && (
              <section className="mt-5 border-t border-white/10 pt-4">
                <h3 className="mb-3 text-xs text-text-primary">공통 설정</h3>
                <label className="flex items-center gap-2 text-xs text-text-primary">
                  <input
                    type="checkbox"
                    checked={settings.enabled}
                    ref={(el) => {
                      if (el) el.indeterminate = enabledMixed;
                    }}
                    onChange={(e) =>
                      applyToIds(ids, () => ({ enabled: e.currentTarget.checked }))
                    }
                  />
                  작동 활성화
                  {enabledMixed && (
                    <span className="text-text-secondary">(혼합)</span>
                  )}
                </label>
              </section>
            )}
          </>
        )}
        {activeTab === "modifier" && <ModifiersSection object={object} />}
        {activeTab === "link" && <LinkSection object={object} />}
      </div>
    </Panel>
  );
}

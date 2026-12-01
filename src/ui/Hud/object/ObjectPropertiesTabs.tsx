import IconButton from "@/components/IconButton";
import { OBJECT_PROPERTIES_TABS } from "@/constants/hud";
import type { ObjectPropertiesTab } from "@/types/hud";

/** 오브젝트 인스펙터 상단의 속성 / 모디파이어 / 연결 아이콘 탭. */
export default function ObjectPropertiesTabs({
  activeTab,
  linkable,
  mixedKinds,
  onChange,
}: {
  activeTab: ObjectPropertiesTab;
  linkable: boolean;
  mixedKinds: boolean;
  onChange: (tab: ObjectPropertiesTab) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="속성 탭"
      className="mb-3 flex shrink-0 items-center gap-0.5 border-b border-white/10 pb-1.5"
    >
      {OBJECT_PROPERTIES_TABS.map((tab) => {
        const hidden = tab.id === "link" && !linkable;
        if (hidden) return null;
        const disabled = mixedKinds && tab.id !== "settings";
        const selected = activeTab === tab.id;
        return (
          <IconButton
            key={tab.id}
            role="tab"
            aria-selected={selected}
            icon={tab.icon}
            label={tab.label}
            active={selected}
            disabled={disabled}
            onClick={() => {
              if (!disabled) onChange(tab.id);
            }}
          />
        );
      })}
    </div>
  );
}

import { Fragment, useEffect, useRef, useState } from "react";
import type { ComponentProps } from "react";
import Button from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import SideTooltip from "@/components/SideTooltip";
import { thumbnailKey, railGroupIdForKind } from "@/constants/assetPresets";
import type { AssetPreset } from "@/constants/assetPresets";
import { filterCatalogAssetGroups, filterCatalogTemplates } from "@/constants/companyCatalogs";
import type { CatalogAssetGroup } from "@/constants/companyCatalogs";
import { loadTemplateProgressive } from "@/stores/actions/loadTemplate";
import { downloadSceneTemplate } from "@/stores/actions/exportSceneTemplate";
import { useSceneStore, EQUIPMENT_NAMES } from "@/stores/useSceneStore";
import { useThumbnailStore } from "@/stores/useThumbnailStore";
import { useLogStore } from "@/stores/useLogStore";
import { useCompanyStore } from "@/stores/useCompanyStore";
import type { EquipmentKind } from "@/types/layout";
import type { SceneTemplate } from "@/types/sceneTemplate";
import TemplatePreview from "@/ui/Hud/template/TemplatePreview";
import LogPanel from "@/ui/Hud/log/LogPanel";
import { cn } from "@/lib/style";
import { useHudStore } from "@/stores/useHudStore";

type IconName = ComponentProps<typeof Icon>["icon"];
type Item = NonNullable<ReturnType<typeof useHudStore.getState>["assetFlyout"]> | "log";
const railButton =
  "flex size-10 shrink-0 items-center justify-center rounded-md text-text-secondary outline-none transition hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-brand-primary";
/** 로그 패널 폭: 로그 한 줄(시간·레벨·메시지)이 줄바꿈 없이 보이도록 넓게, 화면이 좁으면 뷰포트 안으로 제한 */
const LOG_PANEL_WIDTH_CLASS = "w-[720px] max-w-[calc(100vw-6rem)]";
/** In-flow beside the icon rail so the flyout does not overlay the viewport's left side
 *  (PlacementErrors in PanelColumn at left-2, and the 3D view). */
const flyout =
  "simulation-panel relative my-2 ml-2 min-h-0 max-h-[calc(100%-1rem)] overflow-y-auto [scrollbar-gutter:stable] scrollbar-thin rounded-md border border-brand-primary/20 bg-bg-primary/95 py-3 pl-3 pr-1.5 shadow-2xl backdrop-blur-md";

/**
 * Editor-only icon rail: Templates first, then asset groups. Each opens a flyout grid;
 * an asset card starts placement with its preset, a template card loads the layout.
 */
export default function AssetRail() {
  const open = useHudStore((s) => s.assetFlyout);
  const setOpen = useHudStore((s) => s.setAssetFlyout);
  // The log panel is independent of the flyouts: only its own button/close button closes it.
  const [logOpen, setLogOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const pending = useSceneStore((s) => s.pending);
  const objectCount = useSceneStore((s) => s.objects.length);
  const clearScene = useSceneStore((s) => s.clear);
  const errors = useLogStore(
    (s) => s.entries.filter((entry) => entry.level === "error").length,
  );
  const warnings = useLogStore(
    (s) => s.entries.filter((entry) => entry.level === "warning").length,
  );

  // Esc closes the flyout. A click outside closes only the template flyout: an asset category stays open while
  // placing (clicks/drops in the viewport), so several items can be placed in a row.
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (open === "templates" && !root.current?.contains(event.target as Node)) setOpen(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", escape);
    };
  }, [open, setOpen]);

  const toggle = (item: Item) => {
    if (item === "log") setLogOpen((value) => !value);
    else setOpen(open === item ? null : item);
  };
  const catalog = useCompanyStore((s) => s.catalog);
  const assetGroups = catalog ? filterCatalogAssetGroups(catalog) : [];
  const templates = catalog ? filterCatalogTemplates(catalog) : [];
  const items: { id: Item; label: string; icon: string }[] = [
    { id: "templates", label: "템플릿", icon: "LayoutTemplate" },
    ...assetGroups.map((group) => ({
      id: group.id,
      label: group.label,
      icon: group.icon,
    })),
  ];
  const category = assetGroups.find((item) => item.id === open);

  return (
    <div
      ref={root}
      className="pointer-events-auto relative z-300 flex h-full shrink-0"
    >
      <nav
        aria-label="에셋"
        className="flex h-full w-12 flex-col items-center gap-1.5 border-r border-brand-primary/20 bg-bg-primary/85 py-2 backdrop-blur-md"
      >
        {items.map(({ id, label, icon }, index) => (
          <Fragment key={id}>
            {/* Divider is its own element so it doesn't eat into the fixed-size button and push the icon down. */}
            {index === 1 && (
              <span aria-hidden className="h-px w-7 shrink-0 bg-white/10" />
            )}
            <button
              type="button"
              aria-label={label}
              aria-expanded={open === id}
              onClick={() => toggle(id)}
              className={cn(
                railButton,
                "group/tip relative",
                (open === id || (pending != null && railGroupIdForKind(pending) === id)) &&
                  "bg-brand-primary/10 text-brand-primary",
              )}
            >
              <Icon
                icon={icon as IconName}
                aria-hidden="true"
                className="size-5"
              />
              <SideTooltip label={label} />
            </button>
          </Fragment>
        ))}
        <div className="mt-auto flex flex-col items-center gap-1.5">
          <button
            type="button"
            aria-label="로그"
            aria-expanded={logOpen}
            onClick={() => toggle("log")}
            className={cn(
              railButton,
              "group/tip relative",
              logOpen && "bg-brand-primary/10 text-brand-primary",
            )}
          >
            <Icon icon="Terminal" aria-hidden="true" className="size-5" />
            <SideTooltip label="로그" />
            {/* Red (errors) takes precedence over yellow (warnings). */}
            {errors > 0 ? (
              <span
                className="absolute top-1 right-1 size-2 rounded-full bg-fault"
                aria-label={`오류 ${errors}건`}
              />
            ) : warnings > 0 ? (
              <span
                className="absolute top-1 right-1 size-2 rounded-full bg-warning"
                aria-label={`경고 ${warnings}건`}
              />
            ) : null}
          </button>
          <span aria-hidden className="h-px w-7 shrink-0 bg-white/10" />
          <ConfirmDialog
            trigger={
              <button
                type="button"
                aria-label="Scene 전체 지우기"
                className={cn(railButton, "group/tip relative hover:text-fault")}
              >
                <Icon icon="Trash" aria-hidden="true" className="size-5" />
                <SideTooltip label="Scene 전체 지우기" />
              </button>
            }
            title="Scene을 삭제하시겠습니까?"
            description={`설비 ${objectCount}개와 연결, 바닥·벽, 소품이 모두 삭제됩니다.\n 실행 취소(Ctrl+Z)로 되돌릴 수 있습니다.`}
            confirmLabel="전체 지우기"
            danger
            onConfirm={clearScene}
          />
        </div>
      </nav>
      {open === "templates" && <TemplateFlyout templates={templates} onDone={() => setOpen(null)} />}
      {logOpen && (
        <div
          role="region"
          aria-label="로그"
          className={cn(flyout, "mt-auto", LOG_PANEL_WIDTH_CLASS)}
        >
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text-primary">로그</h2>
            <button
              type="button"
              aria-label="로그 닫기"
              title="닫기"
              onClick={() => setLogOpen(false)}
              className="flex size-6 items-center justify-center rounded-md text-text-secondary outline-none transition hover:bg-white/10 hover:text-text-primary focus-visible:ring-1 focus-visible:ring-brand-primary"
            >
              <Icon icon="X" aria-hidden="true" className="size-3.5" />
            </button>
          </div>
          <LogPanel />
        </div>
      )}
      {category && (
        <AssetFlyout group={category} />
      )}
    </div>
  );
}

function TemplateFlyout({ templates, onDone }: { templates: SceneTemplate[]; onDone: () => void }) {
  return (
    <div role="dialog" aria-label="템플릿" data-keeps-shortcuts="" className={cn(flyout, "w-96")}>
      <h2 className="mb-2 text-sm font-semibold text-text-primary">템플릿</h2>
      <div className="grid grid-cols-2 gap-2">
        {templates.map((template) => (
          <button
            key={template.id}
            type="button"
            aria-label={`${template.name} 불러오기`}
            title={template.description}
            onClick={() => {
              loadTemplateProgressive(template);
              onDone();
            }}
            className="flex flex-col gap-1.5 rounded-md border border-white/10 bg-white/5 p-1.5 text-left transition hover:border-sky-400/60 hover:bg-sky-400/10"
          >
            <TemplatePreview template={template} />
            <span className="truncate text-xs font-medium text-text-primary">
              {template.name}
            </span>
            <span className="text-[10px] text-text-secondary">
              {template.equipment.length}개 설비
            </span>
          </button>
        ))}
      </div>
      <Button className="mt-3 w-full" onClick={() => downloadSceneTemplate()} title="현재 배치(연결·문·바닥/벽·GLB 소품·조명 포함)를 템플릿 JSON으로 내려받기">
        현재 배치를 템플릿으로 저장 (JSON)
      </Button>
    </div>
  );
}

type FlyoutPreset = AssetPreset & { placeKind: EquipmentKind };

function AssetFlyout({
  group,
}: {
  group: CatalogAssetGroup;
}) {
  const dragImage = useRef<HTMLCanvasElement>(null);
  const objects = useSceneStore((s) => s.objects);
  const setPending = useSceneStore((s) => s.setPending);
  const thumbnails = useThumbnailStore((s) => s.thumbnails);
  const icon = group.icon;
  const cards: FlyoutPreset[] = group.entries.flatMap((entry) =>
    entry.presets.map((preset) => ({ ...preset, placeKind: preset.kind ?? entry.kind })),
  );
  const placedKinds = new Set(cards.map((preset) => preset.placeKind));
  const placed = objects.filter((object) => placedKinds.has(object.kind)).length;

  return (
    <div
      role="dialog"
      aria-label={`${group.label} 프리셋`}
      data-keeps-shortcuts=""
      className={cn(flyout, "w-72")}
    >
      <canvas
        ref={dragImage}
        width={1}
        height={1}
        aria-hidden
        className="pointer-events-none fixed -left-4 -top-4"
      />
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-text-primary">
          {group.label}
        </h2>
        <span className="text-[10px] text-text-secondary">
          {placed}개 배치됨
        </span>
      </div>
      {groupBySection(cards).map(([section, items]) => (
      <div key={section ?? items[0]?.placeKind ?? "_"} className="mb-2 last:mb-0">
      <h3 className="mb-1 text-[11px] font-semibold text-text-secondary">
        {section ?? EQUIPMENT_NAMES[items[0].placeKind]}
      </h3>
      <div className="grid grid-cols-2 gap-2">
        {items.map((preset) => {
          const key = thumbnailKey(preset.placeKind, preset),
            image = preset.image ?? (key ? thumbnails[key] : undefined);
          return (
            <button
              key={`${preset.placeKind}-${preset.id}`}
              type="button"
              title={preset.description}
              // Floor/wall is drawn by dragging on the ground after picking it, not dropped.
              draggable={preset.placeKind !== "floor"}
              onDragStart={(event) => {
                setPending(preset.placeKind, preset.settings ?? null);
                if (dragImage.current)
                  event.dataTransfer.setDragImage(dragImage.current, 0, 0);
                event.dataTransfer.setData(
                  "application/x-factory-equipment",
                  preset.placeKind,
                );
                event.dataTransfer.effectAllowed = "copy";
              }}
              onDragEnd={() => setPending(null)}
              // The category stays open after placing (only the rail button or Esc closes it).
              onClick={() => setPending(preset.placeKind, preset.settings ?? null)}
              className={cn(
                "flex cursor-grab flex-col gap-1.5 overflow-hidden rounded-md border border-white/10 bg-white/5 p-1.5 text-left transition hover:border-sky-400/60 hover:bg-sky-400/10 active:cursor-grabbing",
                preset.tone === "defect" && "border-l-2 border-l-fault",
                preset.tone === "normal" && "border-l-2 border-l-safe",
              )}
            >
              <span className="flex aspect-4/3 w-full items-center justify-center rounded-sm bg-[radial-gradient(ellipse_at_50%_80%,rgba(0,120,200,0.3),transparent_75%)]">
                {image ? (
                  <img
                    src={image}
                    alt=""
                    draggable={false}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <Icon
                    icon={icon as IconName}
                    aria-hidden="true"
                    className="size-8 text-text-secondary"
                  />
                )}
              </span>
              <span className="text-xs font-medium text-text-primary">
                {preset.label}
              </span>
              <span className="line-clamp-2 text-[10px] leading-4 text-text-secondary">
                {preset.description}
              </span>
            </button>
          );
        })}
      </div>
      </div>
      ))}
    </div>
  );
}

/** Presets grouped by `section` (first-appearance order); unsectioned presets form one untitled group. */
function groupBySection(presets: FlyoutPreset[]): [string | undefined, FlyoutPreset[]][] {
  const groups = new Map<string | undefined, FlyoutPreset[]>();
  for (const preset of presets) {
    const list = groups.get(preset.section);
    if (list) list.push(preset);
    else groups.set(preset.section, [preset]);
  }
  return [...groups];
}

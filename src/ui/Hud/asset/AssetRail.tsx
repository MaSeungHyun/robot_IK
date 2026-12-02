import { Fragment, useEffect, useRef, useState } from "react";
import type { ComponentProps, DragEvent, ReactNode, RefObject } from "react";
import Button from "@/components/Button";
import Separator from "@/components/Separator";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import SideTooltip from "@/components/SideTooltip";
import { ASSET_PRESETS, findPlacementPreset, thumbnailKey, railGroupIdForKind } from "@/constants/assetPresets";
import type { AssetPreset } from "@/constants/assetPresets";
import { filterCatalogAssetGroups, filterCatalogTemplates } from "@/constants/companyCatalogs";
import type { CatalogAssetGroup } from "@/constants/companyCatalogs";
import { loadTemplateProgressive } from "@/stores/actions/loadTemplate";
import { useSceneStore } from "@/stores/useSceneStore";
import { useServerAssetStore } from "@/stores/useServerAssetStore";
import { serverAssetModelUrl, serverAssetThumbnailUrl } from "@/domain/server/serverAssetUrl";
import { placementGhostUrl } from "@/viewport/editor/placementGhostUrl";
import { useGLTF } from "@/lib/three/gltfLoader";
import { useThumbnailStore } from "@/stores/useThumbnailStore";
import { useLogStore } from "@/stores/useLogStore";
import { useCompanyStore } from "@/stores/useCompanyStore";
import type { EquipmentKind, EquipmentSettings } from "@/types/layout";
import type { CachedServerAsset } from "@/types/server";
import type { SceneTemplate } from "@/types/sceneTemplate";
import TemplatePreview from "@/ui/Hud/template/TemplatePreview";
import LogPanel from "@/ui/Hud/log/LogPanel";
import ServerAssetFlyout from "@/ui/Hud/asset/ServerAssetFlyout";
import DownloadedAssetMenu from "@/ui/Hud/asset/DownloadedAssetMenu";
import { isServerApiAvailable } from "@/domain/server/serverClient";
import { useMissingProjectAssets } from "@/domain/server/useProjectServerAssets";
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
  // 서버 에셋(Download)은 일렉트론(서버 IPC)에서만 보인다
  const libraryAvailable = isServerApiAvailable();
  // 이 프로젝트가 쓰는데 아직 받지 않은 서버 에셋이 있으면 Download 버튼에 점을 띄운다
  const missingAssets = useMissingProjectAssets().length;
  const items: { id: Item; label: string; icon: string }[] = [
    { id: "templates", label: "템플릿", icon: "LayoutTemplate" },
    { id: "assets", label: "Assets", icon: "Boxes" },
    ...(libraryAvailable ? [{ id: "library" as const, label: "Download", icon: "CloudDownload" }] : []),
  ];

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
                (open === id || (id === "assets" && pending != null && railGroupIdForKind(pending) != null)) &&
                  "bg-brand-primary/10 text-brand-primary",
              )}
            >
              <Icon
                icon={icon as IconName}
                aria-hidden="true"
                className="size-5"
              />
              <SideTooltip label={label} />
              {id === "library" && missingAssets > 0 && (
                <span
                  className="absolute top-1 right-1 size-2 rounded-full bg-warning"
                  aria-label={`이 프로젝트에 받아야 할 에셋 ${missingAssets}개`}
                />
              )}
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
      {open === "assets" && <AssetFlyout groups={assetGroups} />}
      {libraryAvailable && open === "library" && <ServerAssetFlyout className={cn(flyout, "w-80")} />}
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
      
    </div>
  );
}

type FlyoutPreset = AssetPreset & { placeKind: EquipmentKind };

/** 모델 카드가 아니라 뷰포트에서 영역을 그리는 도구(바닥/벽). 서버 에셋과 상관없이 항상 보인다 */
const TOOL_KIND: EquipmentKind = "floor";

/** All placeable assets in one panel, one section per type; downloaded server assets join their type's section. */
function AssetFlyout({ groups }: { groups: CatalogAssetGroup[] }) {
  const dragImage = useRef<HTMLCanvasElement>(null);
  const objectCount = useSceneStore((s) => s.objects.length);
  const downloaded = useDownloadedAssets();
  const loadCache = useServerAssetStore((s) => s.loadCache);
  const setFlyout = useHudStore((s) => s.setAssetFlyout);
  // 서버 연결이 가능한 앱(일렉트론)에서는 이 프로젝트에 받은 서버 에셋만 모델 카드로 보여 준다.
  // 서버 API 가 없는 웹 미리보기만 내장 모델 카드를 그대로 쓴다.
  const serverOnly = isServerApiAvailable();

  useEffect(() => {
    if (isServerApiAvailable()) void loadCache();
  }, [loadCache]);

  // 같은 설비(kind + preset)를 가리키는 서버 에셋을 받았으면 내장 카드는 숨긴다. 둘 다 보이면 같은 설비가 두 장으로 보인다.
  const downloadedTargets = new Set<string>();
  for (const asset of downloaded) {
    const target = findPlacementPreset(asset.kind, asset.preset);
    if (target) downloadedTargets.add(`${target.kind}-${target.preset.id}`);
  }
  const sections = groups.map((group) => ({
    id: group.id,
    label: group.label,
    cards: group.entries
      // 서버 전용: 모델이 아닌 그리기 도구(바닥/벽)만 내장 카드로 남기고 나머지 내장 모델 카드는 보여 주지 않는다
      .filter((entry) => !serverOnly || entry.kind === TOOL_KIND)
      .flatMap((entry) =>
        entry.presets.map((preset): FlyoutPreset => ({ ...preset, placeKind: preset.kind ?? entry.kind })),
      )
      .filter((preset) => !downloadedTargets.has(`${preset.placeKind}-${preset.id}`)),
    downloads: downloaded.filter((asset) => asset.category === group.id),
  }));
  // Downloaded assets whose category is not one of the five sections still show up (last section, "기타").
  const known = new Set<string>(groups.map((group) => group.id));
  const others = downloaded.filter((asset) => !known.has(asset.category));
  const visibleSections = [
    ...sections.filter((section) => section.cards.length + section.downloads.length > 0),
    ...(others.length > 0 ? [{ id: "other", label: "기타", cards: [] as FlyoutPreset[], downloads: others }] : []),
  ];

  return (
    <div role="dialog" aria-label="Assets" data-keeps-shortcuts="" className={cn(flyout, "w-80 flex flex-col")}>
      <canvas ref={dragImage} width={1} height={1} aria-hidden className="pointer-events-none fixed -left-4 -top-4" />
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-text-primary">Assets</h2>
        <span className="text-[10px] text-text-secondary">{objectCount}개 배치됨</span>
      </div>
      {serverOnly && downloaded.length === 0 && (
        <div className="w-full flex-1 flex flex-col items-center justify-center gap-1 border-text-primary/15 bg-bg-primary/80 text-center">
          <p className="text-sm text-text-primary">프로젝트 에셋이 없습니다.</p>
          <p className="text-sm text-text-secondary">서버에서 에셋을 받아주세요.</p>
          <Button fill={true} className="w-full mt-3 h-8" onClick={() => setFlyout("library")}>바로가기</Button>
        </div>
      )}
      {visibleSections.map((section, index) => (
        <Fragment key={section.id}>
          {index > 0 && <Separator className="my-2" />}
          <AssetSection label={section.label}>
            {section.cards.map((preset) => (
              <PresetCard key={`${preset.placeKind}-${preset.id}`} preset={preset} dragImage={dragImage} />
            ))}
            {section.downloads.map((asset) => (
              <DownloadedCard key={asset.id} asset={asset} dragImage={dragImage} />
            ))}
          </AssetSection>
        </Fragment>
      ))}
    </div>
  );
}

function AssetSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 text-[11px] font-semibold text-text-secondary">{label}</h3>
      <div className="grid grid-cols-2 gap-2">{children}</div>
    </section>
  );
}

const cardClass =
  "relative flex cursor-grab flex-col gap-1.5 overflow-hidden rounded-md border border-white/10 bg-white/5 p-1.5 text-left transition hover:border-sky-400/60 hover:bg-sky-400/10 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40";

function CardImage({ image, icon }: { image?: string | null; icon: string }) {
  return (
    <span className="flex aspect-4/3 w-full items-center justify-center overflow-hidden rounded-sm bg-[radial-gradient(ellipse_at_50%_80%,rgba(0,120,200,0.3),transparent_75%)]">
      {image ? (
        <img src={image} alt="" draggable={false} className="h-full w-full object-contain" />
      ) : (
        <Icon icon={icon as IconName} aria-hidden="true" className="size-8 text-text-secondary" />
      )}
    </span>
  );
}

/** Starts placement of `kind` with `settings` on click or drag (floor/wall is drawn by dragging on the ground, not dropped). */
function usePlacement(kind: EquipmentKind, settings: Partial<EquipmentSettings> | null, dragImage: RefObject<HTMLCanvasElement | null>) {
  const setPending = useSceneStore((s) => s.setPending);
  const start = () => {
    setPending(kind, settings);
    const url = placementGhostUrl(kind, settings);
    if (url) useGLTF.preload(url);
  };
  return {
    draggable: kind !== "floor",
    onDragStart: (event: DragEvent<HTMLButtonElement>) => {
      start();
      if (dragImage.current) event.dataTransfer.setDragImage(dragImage.current, 0, 0);
      event.dataTransfer.setData("application/x-factory-equipment", kind);
      event.dataTransfer.effectAllowed = "copy";
    },
    onDragEnd: () => setPending(null),
    // The panel stays open after placing (only the rail button or Esc closes it).
    onClick: start,
  };
}

function PresetCard({ preset, dragImage }: { preset: FlyoutPreset; dragImage: RefObject<HTMLCanvasElement | null> }) {
  const thumbnails = useThumbnailStore((s) => s.thumbnails);
  const key = thumbnailKey(preset.placeKind, preset);
  const image = preset.image ?? (key ? thumbnails[key] : undefined);
  const placement = usePlacement(preset.placeKind, preset.settings ?? null, dragImage);
  return (
    <button type="button" aria-label={`${preset.label} 배치`} className={cardClass} {...placement}>
      <CardImage image={image} icon={iconForKind(preset.placeKind)} />
      <span className="truncate text-xs font-medium text-text-primary">{preset.label}</span>
    </button>
  );
}

function DownloadedCard({ asset, dragImage }: { asset: CachedServerAsset; dragImage: RefObject<HTMLCanvasElement | null> }) {
  // 프로젝트에 받은 폴더의 썸네일은 simulator-asset://project/<scope>/ 로 읽고, 리비전으로 캐시를 구분한다
  const thumbnail = serverAssetThumbnailUrl(asset);
  const target = findPlacementPreset(asset.kind, asset.preset);
  const settings: Partial<EquipmentSettings> | null = target
    ? { ...(target.preset.settings ?? {}), serverAsset: { id: asset.id, version: asset.version } }
    : null;
  const placement = usePlacement(target?.kind ?? "robot", settings, dragImage);

  const card = !target ? (
    <button type="button" disabled title="이 앱 버전에서 배치할 수 없는 종류입니다" className={cardClass}>
      <CardImage image={thumbnail} icon="Box" />
      <span className="truncate text-xs font-medium text-text-primary">{asset.name}</span>
      <span className="truncate text-[10px] leading-4 text-text-secondary">v{asset.version}</span>
    </button>
  ) : (
    <button
      type="button"
      aria-label={`${asset.name} 배치 (다운로드한 에셋 v${asset.version})`}
      title={`${asset.name} · v${asset.version}`}
      className={cardClass}
      {...placement}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        // Downloaded GLBs load through simulator-asset://; start decoding before the ghost needs it.
        const url = serverAssetModelUrl(asset);
        if (url) useGLTF.preload(url);
      }}
    >
      <CardImage image={thumbnail} icon={iconForKind(target.kind)} />
      <span className="truncate text-xs font-medium text-text-primary">{asset.name}</span>
      <span className="truncate text-[10px] leading-4 text-text-secondary">v{asset.version}</span>
    </button>
  );

  return (
    <DownloadedAssetMenu assets={[asset]}>
      <div className="min-w-0">{card}</div>
    </DownloadedAssetMenu>
  );
}

/** Server assets downloaded into this project (Assets/), one entry per asset id: the server's current version, else the newest download. */
function useDownloadedAssets(): CachedServerAsset[] {
  const cached = useServerAssetStore((s) => s.cached);
  const items = useServerAssetStore((s) => s.items);
  const byId = new Map<string, CachedServerAsset>();
  for (const asset of cached) {
    const current = items.find((item) => item.id === asset.id)?.version;
    const prev = byId.get(asset.id);
    if (!prev) byId.set(asset.id, asset);
    else if (asset.version === current || (prev.version !== current && asset.downloadedAt > prev.downloadedAt)) byId.set(asset.id, asset);
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

function iconForKind(kind: EquipmentKind) {
  return ASSET_PRESETS.find((group) => group.kind === kind)?.icon ?? "Box";
}
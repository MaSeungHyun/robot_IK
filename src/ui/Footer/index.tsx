import { useShallow } from "zustand/react/shallow";
import { FOOTER_HEIGHT_PX } from "@/constants/hud";
import { selectedIds, useSceneStore } from "@/stores/useSceneStore";
import { useLinkModeStore } from "@/stores/useLinkModeStore";
import { useModalTransformStore } from "@/stores/useModalTransformStore";
import { useWalkModeStore } from "@/stores/useWalkModeStore";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { useAgvPathStore } from "@/stores/useAgvPathStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useShuttleZoneStore } from "@/stores/useShuttleZoneStore";
import FpsReadout from "@/ui/Footer/FpsReadout";
import SupportAgvPath from "@/ui/Footer/SupportAgvPath";
import SupportEdit from "@/ui/Footer/SupportEdit";
import SupportG from "@/ui/Footer/SupportG";
import SupportLink from "@/ui/Footer/SupportLink";
import SupportPlace from "@/ui/Footer/SupportPlace";
import SupportPlay from "@/ui/Footer/SupportPlay";
import SupportR from "@/ui/Footer/SupportR";
import SupportWalk from "@/ui/Footer/SupportWalk";

export default function Footer() {
  const editing = useSceneStore((state) => state.editing);
  const pending = useSceneStore((state) => state.pending);
  const linking = useLinkModeStore((state) => state.active);
  const modalMode = useModalTransformStore((state) => state.session?.mode);
  const walking = useWalkModeStore((state) => state.active);
  const drawingFor = useAgvPathStore((state) => state.drawingFor);
  const placingFor = useShuttleZoneStore((state) => state.placingFor);
  const renderer = useViewportSettingsStore((state) => state.activeRenderer);
  const projectName = useProjectStore((state) => state.current?.name ?? null);
  const projectDirty = useProjectStore((state) => state.dirty);
  const objectCount = useSceneStore(
    (state) => state.objects.filter((object) => object.kind !== "floor").length,
  );
  const linkCount = useSceneStore((state) => state.links.length);
  const selection = useSceneStore(
    useShallow((state) => {
      const ids = selectedIds(state);
      if (ids.length === 0) return { count: 0, name: null as string | null, x: 0, z: 0 };
      if (ids.length > 1) return { count: ids.length, name: null, x: 0, z: 0 };
      const object = state.objects.find((entry) => entry.id === ids[0]);
      return {
        count: 1,
        name: object?.name ?? null,
        x: object?.x ?? 0,
        z: object?.z ?? 0,
      };
    }),
  );

  const left = modalMode === "move" ? (
    <SupportG />
  ) : modalMode === "rotate" ? (
    <SupportR />
  ) : pending || placingFor ? (
    <SupportPlace />
  ) : drawingFor ? (
    <SupportAgvPath />
  ) : linking ? (
    <SupportLink />
  ) : editing ? (
    <SupportEdit />
  ) : walking ? (
    <SupportWalk />
  ) : (
    <SupportPlay />
  );

  return (
    <footer
      aria-label="애플리케이션 푸터"
      className="pointer-events-auto relative z-50 flex shrink-0 items-center justify-between gap-3 border-t border-brand-primary/10 bg-bg-primary px-2 text-text-secondary"
      style={{ height: FOOTER_HEIGHT_PX }}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1">{left}</div>
      <div className="flex min-w-0 shrink-0 items-center gap-2.5 text-[11px] tabular-nums">
        {projectName && (
          <>
            <span className="flex min-w-0 items-center gap-1 text-text-primary" title={`${projectName} ${projectDirty ? "저장하지 않은 상태" : ""}`}>
              <span className="max-w-48 truncate">{projectName}</span>
              {projectDirty && (
                <span className="shrink-0" aria-label="저장되지 않은 변경 사항">- 수정됨</span>
              )}
            </span>
            <span className="h-3 w-px bg-white/10" aria-hidden />
          </>
        )}
        <span className="whitespace-nowrap font-bold text-info">
          {renderer === "webgpu" ? "WebGPU" : renderer === "webgl" ? "WebGL" : "렌더러"}
        </span>
        <span className="h-3 w-px bg-white/10" aria-hidden />
        <span className="whitespace-nowrap">
          <FpsReadout />
          <span className="ml-1">FPS</span>
        </span>
        <span className="h-3 w-px bg-white/10" aria-hidden />
        <span className="whitespace-nowrap">설비 {objectCount}</span>
        <span className="whitespace-nowrap">연결 {linkCount}</span>
        <span className="h-3 w-px bg-white/10" aria-hidden />
        <SelectionStatus selection={selection} />
      </div>
    </footer>
  );
}

function SelectionStatus({
  selection,
}: {
  selection: { count: number; name: string | null; x: number; z: number };
}) {
  if (selection.count === 0) {
    return <span className="whitespace-nowrap text-text-secondary/70">선택 없음</span>;
  }
  if (selection.count > 1) {
    return (
      <span className="whitespace-nowrap text-text-primary">
        {selection.count}개 선택
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      <span className="max-w-40 truncate text-text-primary">{selection.name ?? "선택됨"}</span>
      <span className="whitespace-nowrap text-text-secondary">
        {selection.x.toFixed(2)}, {selection.z.toFixed(2)}
      </span>
    </span>
  );
}

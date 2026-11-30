import HintKey from "@/ui/Footer/HintKey";
import { useAgvPathStore } from "@/stores/useAgvPathStore";
import { useSceneStore } from "@/stores/useSceneStore";

/** Footer support row while drawing an AGV path. */
export default function SupportAgvPath() {
  const drawingFor = useAgvPathStore((state) => state.drawingFor);
  const pathCount = useSceneStore((state) =>
    drawingFor ? (state.settings[drawingFor]?.agvPath?.length ?? 0) : 0,
  );
  return (
    <>
      <HintKey mouse="left" label="점 추가" />
      <HintKey shortcut="Enter" label="종료" />
      <HintKey shortcut="ESC" label="종료" />
      <span className="ml-1 px-1 text-[11px] tabular-nums text-text-secondary">
        점 {pathCount}개
      </span>
    </>
  );
}

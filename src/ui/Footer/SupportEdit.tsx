import Keycap from "@/components/Keycap";
import { useLinkModeStore } from "@/stores/useLinkModeStore";
import { useModalTransformStore, type ModalMode } from "@/stores/useModalTransformStore";
import { useSceneStore } from "@/stores/useSceneStore";


function startModalTransform(mode: ModalMode) {
  if (useModalTransformStore.getState().session) return;
  const state = useSceneStore.getState();
  if (!state.editing || state.pending || !state.selected) return;
  const object = state.objects.find((entry) => entry.id === state.selected);
  if (!object) return;
  useLinkModeStore.getState().setActive(false);
  useModalTransformStore.getState().begin({
    mode,
    id: object.id,
    origin: { x: object.x, z: object.z, yaw: object.yaw },
    created: false,
  });
}

/** Default edit-mode Footer shortcuts (W/G/R/L) when no special phase is active. */
export default function SupportEdit() {
  const tool = useSceneStore((state) => state.tool);
  const pending = useSceneStore((state) => state.pending);
  const selected = useSceneStore((state) => state.selected);
  const linking = useLinkModeStore((state) => state.active);
  const canTransform = !!selected && !pending;

  return (
    <>
      <Keycap
        shortcut="W"
        label="선택"
        active={!linking && tool === "select"}
        onClick={() => {
          useLinkModeStore.getState().setActive(false);
          useSceneStore.getState().setTool("select");
        }}
      />
      <Keycap
        shortcut="G"
        label="이동"
        disabled={!canTransform}
        onClick={() => startModalTransform("move")}
      />
      <Keycap
        shortcut="R"
        label="회전"
        disabled={!canTransform}
        onClick={() => startModalTransform("rotate")}
      />
      <span aria-hidden className="mx-0.5 h-3.5 w-px shrink-0 bg-white/10" />
      <Keycap
        shortcut="L"
        label="연결"
        onClick={() => useLinkModeStore.getState().toggle()}
      />
      <Keycap
        shortcut="F"
        label="오브젝트로 이동"
      />
      <Keycap
        shortcut="Del"
        label="오브젝트 삭제"
      />     
    </>
  );
}

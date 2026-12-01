import { useLinkModeStore } from "@/stores/useLinkModeStore";
import type { ThreeEvent } from "@react-three/fiber";
import { useSceneStore } from "@/stores/useSceneStore";
import { useHudStore } from "@/stores/useHudStore";
import { useCargoStore } from "@/stores/useCargoStore";
import { isSelectionClick } from "@/viewport/selection/isSelectionClick";
import { isBlockedByTransformGizmo, nextEquipmentIdAlongRay, nextSelectableTarget, type SelectableTarget } from "@/viewport/selection/selectAlongRay";

/** A press held longer than this is a hold or a slow camera drag, not a click. */
const CLICK_MAX_MS = 400;
let pressedAt = 0;
if (typeof window !== "undefined")
  window.addEventListener("pointerdown", () => { pressedAt = performance.now(); }, { capture: true, passive: true });

/** Same path as the equipment list: inspect the object and switch the HUD to Details. */
export function openEquipmentDetails(id: string) {
  useSceneStore.getState().inspect(id);
  useHudStore.getState().selectInspectorTab("details");
}

export function inspectEquipment(event: ThreeEvent<MouseEvent>, id: string) {
  if (event.button !== 0 || event.delta > 2 || useSceneStore.getState().editing) return;

  event.stopPropagation();
  openEquipmentDetails(id);
}

/**
 * Viewport click on an equipment object. Edit mode keeps plain selection; Play mode opens the
 * object's Details for a short, still left click (orbit drags and long presses are ignored).
 */
export function clickEquipment(event: ThreeEvent<MouseEvent>, id: string) {
  const scene = useSceneStore.getState();
  // 편집 모드 선택 순환은 같은 지점 연속 클릭(detail 2+)도 받아야 한다.
  if (!isSelectionClick(event, scene.editing)) return;
  if (scene.editing) {
    if (scene.pending) return;
    event.stopPropagation();
    // A click on a transform gizmo must not cycle the selection behind it.
    if (isBlockedByTransformGizmo(event)) return;
    // Link mode: equipment meshes are not selectable; only link marks (LinkMarkers) call pickLinkEnd.
    if (useLinkModeStore.getState().active) return;
    // Shift/Ctrl(Cmd)+click toggles the object in the multi-selection.
    const e = event.nativeEvent;
    if (e.shiftKey || e.ctrlKey || e.metaKey) scene.toggleSelect(id);
    else scene.selectInViewport(nextEquipmentIdAlongRay(event, id));
    return;
  }
  event.stopPropagation();
  if (performance.now() - pressedAt <= CLICK_MAX_MS) applyPlayClick(event, { kind: "equipment", id });
}

/** Play mode: cycle through overlapping boxes and equipment along the same ray. */
function applyPlayClick(event: ThreeEvent<MouseEvent>, fallback: SelectableTarget) {
  if (isBlockedByTransformGizmo(event)) return;
  const next = nextSelectableTarget(event, fallback);
  if (next.kind === "box") {
    useCargoStore.getState().selectBox(next.id);
    useHudStore.getState().selectInspectorTab("details");
    return;
  }
  openEquipmentDetails(next.id);
}

const setCursor = (cursor: string) => { document.body.style.cursor = cursor; };
/** Pointer cursor over clickable objects in Play mode. */
export const playHover = {
  onPointerOver: (event: ThreeEvent<PointerEvent>) => {
    if (useSceneStore.getState().editing) return;
    event.stopPropagation();
    setCursor("pointer");
  },
  onPointerOut: () => { if (!useSceneStore.getState().editing) setCursor(""); },
};
export const resetCursor = () => setCursor("");

/** Play-mode click on a cargo box: select it (not the equipment behind) and open its Details. */
export function clickBox(event: ThreeEvent<MouseEvent>, id: string) {
  if (!isSelectionClick(event) || useSceneStore.getState().editing) return;
  event.stopPropagation();
  applyPlayClick(event, { kind: "box", id });
}

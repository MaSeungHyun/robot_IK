import { selectedIds, useSceneStore } from "@/stores/useSceneStore";
import { useModalTransformStore, type EditorClipboard } from "@/stores/useModalTransformStore";

/** Snapshot of the current (multi-)selection for copy or duplicate. */
function selectionClipboard(): EditorClipboard | null {
  const state = useSceneStore.getState();
  if (!state.editing || !state.selected) return null;
  const selected = selectedIds(state);
  const items: EditorClipboard["items"] = [];
  const seen = new Set<string>();
  const add = (id: string) => {
    if (seen.has(id)) return;
    const object = state.objects.find((entry) => entry.id === id);
    const settings = state.settings[id];
    if (!object || !settings) return;
    seen.add(id);
    items.push({ object: structuredClone(object), settings: structuredClone(settings) });
  };
  for (const id of selected) add(id);
  // Shuttle / loaded AMR: the mounted pallet is copied with it, even if it was not selected.
  for (const id of selected) {
    if (state.objects.find((entry) => entry.id === id)?.kind !== "amr") continue;
    for (const pallet of state.objects) {
      if (pallet.kind === "pallet" && state.settings[pallet.id]?.mountedOn === id) add(pallet.id);
    }
  }
  if (!items.length) return null;
  return {
    items,
    links: structuredClone(state.links.filter((link) => seen.has(link.from) && seen.has(link.to))),
    selected,
  };
}

function pasteSource(source: EditorClipboard) {
  const scene = useSceneStore.getState();
  if (!scene.editing || scene.pending) return;
  const ids = scene.duplicateMany(source.items, source.links, source.selected);
  if (!ids?.length) return;
  const id = ids[ids.length - 1];
  const object = useSceneStore.getState().objects.find((entry) => entry.id === id);
  if (!object) return;
  useModalTransformStore.getState().begin({
    mode: "move",
    id,
    origin: { x: object.x, z: object.z, yaw: object.yaw },
    created: true,
  });
}

export function copySelected() {
  const payload = selectionClipboard();
  if (payload) useModalTransformStore.getState().copy(payload);
}

/** Duplicate the current selection without replacing the clipboard. */
export function duplicateSelected() {
  const payload = selectionClipboard();
  if (payload) pasteSource(payload);
}

export function pasteClipboard() {
  const clipboard = useModalTransformStore.getState().clipboard;
  if (clipboard) pasteSource(clipboard);
}

import { useEffect } from "react";
import { selectedIds, useSceneStore } from "../stores/useSceneStore";
import { useModalTransformStore, type ModalMode } from "../stores/useModalTransformStore";
import { useLinkModeStore } from "../stores/useLinkModeStore";
import { hasMod, isImeKey, isModShortcut, isShortcutUiBlocked, isTypingInField } from "@/lib/keyboard";

function begin(mode: ModalMode, id: string, created = false) {
  const object = useSceneStore.getState().objects.find((entry) => entry.id === id);
  if (!object) return;
  useModalTransformStore.getState().begin({ mode, id, origin: { x: object.x, z: object.z, yaw: object.yaw }, created });
}

function paste(source: ReturnType<typeof useModalTransformStore.getState>["clipboard"]) {
  if (!source) return;
  const id = useSceneStore.getState().duplicate(source.object, source.settings);
  if (id) begin("move", id, true);
}

export default function useEditorShortcuts(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const keydown = (event: KeyboardEvent) => {
      const state = useSceneStore.getState();
      if (!state.editing || event.defaultPrevented) return;
      if (isTypingInField(event.target)) return;
      // Modifier shortcuts (Ctrl+Z) must still work mid-IME; letter tools wait until composition ends.
      if (!hasMod(event) && isImeKey(event)) return;
      // Non-modal flyouts (Asset panel, data-keeps-shortcuts) do not block the editor shortcuts.
      if (isShortcutUiBlocked(event)) return;
      const modal = useModalTransformStore.getState();
      if (modal.session) return; // ModalTransform owns the keyboard while G/R is active.
      const mod = hasMod(event);
      const selected = state.selected ? state.objects.find((object) => object.id === state.selected) : undefined;
      if (isModShortcut(event, "KeyZ")) {
        event.preventDefault();
        if (event.shiftKey) state.redo();
        else state.undo();
      } else if (isModShortcut(event, "KeyY") && !event.shiftKey) {
        event.preventDefault();
        state.redo();
      } else if (isModShortcut(event, "KeyC") && selected) {
        event.preventDefault();
        modal.copy({ object: selected, settings: state.settings[selected.id] });
      } else if (isModShortcut(event, "KeyV") && modal.clipboard && !state.pending) {
        event.preventDefault();
        paste(modal.clipboard);
      } else if (isModShortcut(event, "KeyD") && selected && !state.pending) {
        event.preventDefault();
        paste({ object: selected, settings: state.settings[selected.id] });
      } else if (!mod && !event.altKey && (event.code === "KeyG" || event.code === "KeyR") && selected && !state.pending) {
        event.preventDefault();
        begin(event.code === "KeyG" ? "move" : "rotate", selected.id);
      } else if (!mod && !event.altKey && event.code === "KeyL") {
        event.preventDefault();
        useLinkModeStore.getState().toggle();
      } else if (!mod && !event.altKey && event.code === "KeyW") {
        event.preventDefault();
        useLinkModeStore.getState().setActive(false);
        state.setTool("select");
      } else if (event.code === "Escape" && useLinkModeStore.getState().active) {
        const link = useLinkModeStore.getState();
        event.preventDefault();
        if (link.source || link.selectedLink) {
          link.setSource(null);
          link.selectLink(null);
        } else link.setActive(false);
      } else if ((event.code === "Delete" || event.code === "Backspace") && useLinkModeStore.getState().selectedLink) {
        event.preventDefault();
        state.removeLink(useLinkModeStore.getState().selectedLink!);
      } else if (event.code === "Escape" && state.tool !== "select") {
        // Last step of the Esc chain: fall back to the Select tool. The (multi-)selection is kept;
        // clicking empty space clears it.
        event.preventDefault();
        state.setTool("select");
      } else if ((event.code === "Delete" || event.code === "Backspace") && state.selected) {
        event.preventDefault();
        state.removeMany(selectedIds(state));
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [enabled]);
}

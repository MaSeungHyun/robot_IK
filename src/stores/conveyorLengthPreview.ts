import { useSyncExternalStore } from "react";

type Preview = { id: string; length: number; x?: number; z?: number };
type Listener = () => void;

let current: Preview | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener();
}

/** Lightweight drag preview for the inspector length field and the minimap. Does not touch the scene `objects` array. */
export function setConveyorLengthPreview(id: string, length: number, pose?: { x: number; z: number }) {
  if (current && current.id === id && current.length === length && current.x === pose?.x && current.z === pose?.z) return;
  current = { id, length, x: pose?.x, z: pose?.z };
  emit();
}

export function clearConveyorLengthPreview(id?: string) {
  if (!current) return;
  if (id && current.id !== id) return;
  current = null;
  emit();
}

export function subscribeConveyorLengthPreview(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getConveyorLengthPreview() {
  return current;
}

/** Subscribe a single inspector field to the in-flight drag length, if any, for this conveyor. */
export function useConveyorLengthPreview(id: string): number | null {
  return useSyncExternalStore(
    subscribeConveyorLengthPreview,
    () => (current?.id === id ? current.length : null),
    () => null,
  );
}

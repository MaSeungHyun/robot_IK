import { useSceneStore } from "@/stores/useSceneStore";

/** Conveyor role from the scene settings (arrow colour / flow style); "box" when unset. */
export const useConveyorRole = (id: string) => useSceneStore((state) => state.settings[id]?.conveyorRole ?? "box");

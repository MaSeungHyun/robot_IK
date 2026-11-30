import Keycap from "@/components/Keycap";
import { useWalkModeStore } from "@/stores/useWalkModeStore";

/** Footer support row while first-person walk mode is active. */
export default function SupportWalk() {
  return (
    <>
      <Keycap shortcut="WASD" label="이동" />
      <Keycap shortcut="Shift" label="달리기" />
      <Keycap
        shortcut="Esc"
        label="종료"
        onClick={() => useWalkModeStore.getState().setActive(false)}
      />
    </>
  );
}

import HintKey from "@/ui/Footer/HintKey";
import { useModalTransformStore } from "@/stores/useModalTransformStore";
import { AXIS_COLOR } from "@/viewport/editor/axisColors";

/** Footer support row while modal translate (G) is active. */
export default function SupportG() {
  const axis = useModalTransformStore((state) => state.axis);
  return (
    <>
      <HintKey shortcut="X" label="X축 이동" active={axis === "x"} accent={AXIS_COLOR.x} />
      <HintKey shortcut="Z" label="Z축 이동" active={axis === "z"} accent={AXIS_COLOR.z} />
      <HintKey mouse="left" label="적용" />
      <HintKey shortcut="ESC" label="이동 취소" />
    </>
  );
}

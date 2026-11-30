import HintKey from "@/ui/Footer/HintKey";

/** Footer support row while modal rotate (R) is active. */
export default function SupportR() {
  return (
    <>
      <HintKey shortcut="Shift" label="스냅 해제" />
      <HintKey mouse="left" label="적용" />
      <HintKey shortcut="ESC" label="회전 취소" />
    </>
  );
}

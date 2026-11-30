import HintKey from "@/ui/Footer/HintKey";
import { useLinkModeStore } from "@/stores/useLinkModeStore";

/** Footer support row while Link Mode (L) is active. */
export default function SupportLink() {
  const source = useLinkModeStore((state) => state.source);
  const selectedLink = useLinkModeStore((state) => state.selectedLink);
  if (selectedLink) {
    return (
      <>
        <HintKey shortcut="Del" label="연결 삭제" />
        <HintKey shortcut="ESC" label="선택 해제" />
      </>
    );
  }
  if (source) {
    return (
      <>
        <HintKey mouse="left" label="대상 설비 선택" />
        <HintKey shortcut="ESC" label="선택 취소" />
      </>
    );
  }
  return (
    <>
      <HintKey mouse="left" label="연결할 설비 선택" />
      <HintKey shortcut="ESC" label="연결 종료" />
    </>
  );
}

import Keycap from "@/components/Keycap";

/** Footer support row in play mode (camera bookmarks and frame-selected). */
export default function SupportPlay() {
  return (
    <>
      <Keycap shortcut="F" label="선택 항목 보기" />
      <Keycap shortcut="1-0" label="카메라 위치" />
      <Keycap shortcut="Shift+1-0" label="위치 저장" />
    </>
  );
}

import { useRef } from "react";
import type { Group } from "three";
import AgvPaths from "@/viewport/editor/AgvPaths";
import ShuttleZones from "@/viewport/editor/ShuttleZones";
import { useOverlayHelper } from "@/viewport/useOverlayHelper";

/** 편집용 오버레이(셔틀 구역, AGV 경로). 표시 여부는 각 컴포넌트가 담당한다. */
export default function EditorOverlays() {
  const root = useRef<Group>(null);
  useOverlayHelper(root);
  return (
    <group ref={root}>
      <ShuttleZones />
      <AgvPaths />
    </group>
  );
}

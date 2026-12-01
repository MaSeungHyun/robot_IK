import { useMemo } from "react";
import { displayLineLabel, isLineSignEnabled } from "@/domain/layout/lineLabel";
import { asrsFrame, asrsGridSlots, asrsParams } from "@/domain/rack/asrsLayout";
import { createPlaceholderAsrsRack } from "@/lib/three/craneModels";
import AsrsLineLabel from "@/models/Rack/AsrsLineLabel";
import { useSceneStore } from "@/stores/useSceneStore";

/**
 * AS/RS 랙 본체. 칸 수(asrsBays / asrsLevels / asrsDepth)로 절차적 프레임을 만들고,
 * 라인 표시가 켜져 있으면 양 끝 짧은 면(뚜껑 상단에서 아래로)에 간판을 붙인다.
 */
export default function RackAsrs({ id }: { id: string }) {
  const bays = useSceneStore((state) => state.settings[id]?.asrsBays);
  const levels = useSceneStore((state) => state.settings[id]?.asrsLevels);
  const depth = useSceneStore((state) => state.settings[id]?.asrsDepth);
  const showLineSign = useSceneStore((state) => isLineSignEnabled(state.settings[id]));
  const text = useSceneStore((state) => displayLineLabel(state.settings[id]));
  const params = useMemo(() => asrsParams({ asrsBays: bays, asrsLevels: levels, asrsDepth: depth }), [bays, levels, depth]);
  const slots = useMemo(() => asrsGridSlots(params), [params]);
  const frame = useMemo(() => asrsFrame(slots), [slots]);
  const root = useMemo(() => createPlaceholderAsrsRack(slots), [slots]);
  return (
    <group>
      <primitive object={root} dispose={null} userData={{ excludeFromInstancing: true }} />
      {showLineSign ? <AsrsLineLabel text={text} frame={frame} /> : null}
    </group>
  );
}

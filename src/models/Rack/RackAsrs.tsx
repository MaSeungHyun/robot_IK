import { useMemo } from "react";
import { displayArrayLineLabel } from "@/domain/layout/arrayGroup";
import { isLineSignEnabled } from "@/domain/layout/lineLabel";
import { asrsFrame, asrsGridSlots, asrsParams } from "@/domain/rack/asrsLayout";
import { createPlaceholderAsrsRack } from "@/lib/three/craneModels";
import AsrsLineLabel from "@/models/Rack/AsrsLineLabel";
import { useSceneStore } from "@/stores/useSceneStore";

/**
 * AS/RS 랙 본체. 칸 수(asrsBays / asrsLevels / asrsDepth)로 절차적 프레임을 만들고,
 * 라인 표시가 켜져 있으면 양 끝 짧은 면에 세로형 간판을 붙인다 (상단은 뚜껑보다 약간 아래).
 */
export default function RackAsrs({ id }: { id: string }) {
  const bays = useSceneStore((state) => state.settings[id]?.asrsBays);
  const levels = useSceneStore((state) => state.settings[id]?.asrsLevels);
  const depth = useSceneStore((state) => state.settings[id]?.asrsDepth);
  const showLineSign = useSceneStore((state) => isLineSignEnabled(state.settings[id]));
  const text = useSceneStore((state) => displayArrayLineLabel(id, state.objects, state.settings));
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

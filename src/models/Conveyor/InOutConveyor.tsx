import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { snapRailInOutLength } from "@/constants/railInOutConveyor";
import { useGLTF } from "@/lib/three/gltfLoader";
import { railInOutUrl } from "@/models/Conveyor/glbConveyors";
import {
  createInOutConveyor,
  layoutInOutConveyor,
  registerInOutPreview,
  unregisterInOutPreview,
} from "@/models/Conveyor/inOutConveyorModel";
import ConveyorBase from "@/models/Conveyor/ConveyorBase";
import { beltTop } from "@/models/Conveyor/conveyorGeometry";
import { createPooledFlowArrows, layoutPooledFlowArrows } from "@/models/Conveyor/conveyorTemplate";
import { useConveyorRole } from "@/models/Conveyor/useConveyorRole";

if (railInOutUrl) useGLTF.preload(railInOutUrl);

const alongBelt = (length: number) => (s: number) => ({ x: 0, z: s - length / 2, yaw: 0 });

/** 입하/출고 straight: rail_in_out.glb 끝단은 고정, 중간은 캐시된 타일을 배치/스케일한다. 길이 변경 시 지오메트리 재생성 없음. */
export default function InOutConveyor({ url, length, id }: { url: string; length: number; id: string }) {
  const { scene } = useGLTF(url);
  const L = snapRailInOutLength(length);
  const role = useConveyorRole(id);
  const model = useMemo(() => createInOutConveyor(scene), [scene]);
  const arrows = useMemo(() => createPooledFlowArrows(role), [role]);
  const topRef = useRef(0);

  useLayoutEffect(() => {
    layoutInOutConveyor(model, L);
    if (!topRef.current) topRef.current = beltTop(model);
    layoutPooledFlowArrows(arrows, L, topRef.current, alongBelt(L));
  }, [model, arrows, L]);

  useEffect(() => {
    registerInOutPreview(id, {
      layout(nextLength) {
        const snapped = layoutInOutConveyor(model, nextLength);
        const top = topRef.current || (topRef.current = beltTop(model));
        layoutPooledFlowArrows(arrows, snapped, top, alongBelt(snapped));
      },
    });
    return () => unregisterInOutPreview(id);
  }, [id, model, arrows]);

  return <ConveyorBase model={model} arrows={arrows} />;
}

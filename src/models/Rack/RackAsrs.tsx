import { Suspense, useEffect, useMemo } from "react";
import type { Object3D } from "three";
import { asrsRackUrl } from "@/constants/modelAssets";
import { asrsGridSlots, asrsParams, registerAsrsModelSlots } from "@/domain/rack/asrsLayout";
import { useGLTF } from "@/lib/three/gltfLoader";
import { createPlaceholderAsrsRack } from "@/lib/three/craneModels";
import { flushRigReport } from "@/lib/three/glbRig";
import { extractAsrsSlots } from "@/models/Rack/asrsRackExtract";
import { useSceneStore } from "@/stores/useSceneStore";
import ModelErrorBoundary from "@/viewport/models/ModelErrorBoundary";

if (asrsRackUrl) useGLTF.preload(asrsRackUrl);

type GridParams = { bays?: number; levels?: number; depth?: 1 | 2 };

/**
 * AS/RS 랙 본체. `source` = Rack_AS.glb 복제본 (없거나 슬롯 empty 가 없으면 설정 격자로 만든 플레이스홀더).
 * GLB 의 슬롯은 등록되어 시뮬레이션의 슬롯 목록(domain/rack/asrsLayout.ts)이 된다.
 */
function RackBody({ source, grid, label }: { source: Object3D | null; grid: GridParams; label: string }) {
  const model = useMemo(() => {
    const glb = source ? extractAsrsSlots(source) : null;
    if (source && glb && glb.slots.length) return { root: source, slots: glb.slots, report: glb.report, placeholder: false, reportGlb: false };
    // 플레이스홀더도 같은 추출기를 거친다 (슬롯 이름 규약이 코드와 어긋나면 여기서 드러남).
    const root = createPlaceholderAsrsRack(asrsGridSlots(asrsParams({ asrsBays: grid.bays, asrsLevels: grid.levels, asrsDepth: grid.depth })));
    return { root, slots: [], report: glb ? glb.report : extractAsrsSlots(root).report, placeholder: true, reportGlb: glb !== null };
  }, [source, grid.bays, grid.levels, grid.depth]);

  useEffect(() => {
    flushRigReport(label, model.report, model.placeholder && !model.reportGlb);
    if (!model.placeholder) registerAsrsModelSlots(model.slots);
  }, [model, label]);

  return <primitive object={model.root} dispose={null} userData={{ excludeFromInstancing: true }} />;
}

function RackGlb({ url, grid }: { url: string; grid: GridParams }) {
  const { scene } = useGLTF(url);
  const root = useMemo(() => scene.clone(true), [scene]);
  return <RackBody source={root} grid={grid} label="Rack_AS.glb" />;
}

/** AS/RS 랙: Rack_AS.glb 가 있으면 그 모델, 없거나 실패하면 설정(bay·단·깊이)으로 만든 플레이스홀더. */
export default function RackAsrs({ id }: { id: string }) {
  const bays = useSceneStore((state) => state.settings[id]?.asrsBays);
  const levels = useSceneStore((state) => state.settings[id]?.asrsLevels);
  const depth = useSceneStore((state) => state.settings[id]?.asrsDepth);
  const grid = useMemo(() => ({ bays, levels, depth }), [bays, levels, depth]);
  const placeholder = <RackBody source={null} grid={grid} label="Rack_AS" />;
  if (!asrsRackUrl) return placeholder;
  return (
    <ModelErrorBoundary label="Rack_AS.glb" fallback={placeholder}>
      <Suspense fallback={null}>
        <RackGlb url={asrsRackUrl} grid={grid} />
      </Suspense>
    </ModelErrorBoundary>
  );
}

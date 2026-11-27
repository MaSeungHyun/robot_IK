import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group, Object3D } from "three";
import { craneUrl } from "@/constants/modelAssets";
import { craneRestAxes, defaultCraneRig, registerCraneModelRig, type CraneAxes, type CraneRig } from "@/domain/crane/craneRig";
import { useGLTF } from "@/lib/three/gltfLoader";
import { flushRigReport, markDynamic } from "@/lib/three/glbRig";
import { createPlaceholderCrane } from "@/lib/three/craneModels";
import { applyCraneAxes, craneWrapperTravelZ, extractCraneRig } from "@/models/StackerCrane/craneRigExtract";
import { useSceneStore } from "@/stores/useSceneStore";
import ModelErrorBoundary from "@/viewport/models/ModelErrorBoundary";

if (craneUrl) useGLTF.preload(craneUrl);

/** 크레인 3축 값을 돌려주는 함수 (시뮬레이션 연결 전에는 없음 = 저장 자세). TransferModel 의 view 와 같은 방식. */
export type CraneView = () => CraneAxes | null;

/**
 * 크레인 본체. `source` = 실제 GLB 복제본 (없으면 플레이스홀더). 어느 쪽이든 같은 추출기가 rig 와 구동 노드를 읽는다.
 * 규약 노드가 하나도 없는 GLB 는 오류를 남기고 플레이스홀더로 대체한다.
 */
function CraneBody({ source, fallback, view, label }: { source: Object3D | null; fallback: CraneRig; view?: CraneView; label: string }) {
  const model = useMemo(() => {
    // 크레인은 움직이므로 어느 경우든 메쉬를 인스턴싱에서 뺀다.
    if (source) markDynamic(source);
    if (source) {
      const glb = extractCraneRig(source, fallback, false);
      if (!glb.empty) return { root: source, ...glb, placeholder: false, reportGlb: false };
      const root = createPlaceholderCrane(fallback);
      markDynamic(root);
      return { root, ...extractCraneRig(root, fallback, true), report: glb.report, placeholder: true, reportGlb: true };
    }
    const root = createPlaceholderCrane(fallback);
    markDynamic(root);
    return { root, ...extractCraneRig(root, fallback, true), placeholder: true, reportGlb: false };
  }, [source, fallback]);
  const wrapper = useRef<Group>(null);

  useEffect(() => {
    // 플레이스홀더는 조용히, 실제 GLB (또는 규약 노드가 없어 대체된 GLB) 는 검증 결과를 로그로 남긴다.
    flushRigReport(label, model.report, model.placeholder && !model.reportGlb);
    if (!model.placeholder) registerCraneModelRig(model.rig);
  }, [model, label]);

  const apply = (axes: CraneAxes) => {
    applyCraneAxes(model.bind, model.rig, axes);
    // Crane_Travel 노드가 없으면 모델 전체를 주행시킨다 (경고는 추출 시 이미 남김).
    if (!model.bind.travel) wrapper.current?.position.setZ(craneWrapperTravelZ(model.rig, axes));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- apply 는 model 에만 의존한다
  useEffect(() => apply(craneRestAxes(model.rig)), [model]);
  useFrame(() => {
    const axes = view?.();
    if (axes) apply(axes);
  });

  return (
    <group ref={wrapper}>
      <primitive object={model.root} dispose={null} userData={{ excludeFromInstancing: true }} />
    </group>
  );
}

function CraneGlb({ url, fallback, view }: { url: string; fallback: CraneRig; view?: CraneView }) {
  const { scene } = useGLTF(url);
  const root = useMemo(() => scene.clone(true), [scene]);
  return <CraneBody source={root} fallback={fallback} view={view} label="StackerCrane.glb" />;
}

/** 스태커 크레인: StackerCrane.glb 가 있으면 그 모델, 없거나 실패하면 절차적 플레이스홀더. */
export default function StackerCrane({ id, view }: { id: string; view?: CraneView }) {
  const railLength = useSceneStore((state) => state.settings[id]?.craneRailLength);
  const mastHeight = useSceneStore((state) => state.settings[id]?.craneMastHeight);
  const fallback = useMemo(() => defaultCraneRig({ craneRailLength: railLength, craneMastHeight: mastHeight }), [railLength, mastHeight]);
  const placeholder = <CraneBody source={null} fallback={fallback} view={view} label="StackerCrane" />;
  if (!craneUrl) return placeholder;
  return (
    <ModelErrorBoundary label="StackerCrane.glb" fallback={placeholder}>
      <Suspense fallback={null}>
        <CraneGlb url={craneUrl} fallback={fallback} view={view} />
      </Suspense>
    </ModelErrorBoundary>
  );
}

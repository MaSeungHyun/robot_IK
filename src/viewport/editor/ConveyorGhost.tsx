import { useEffect, useMemo } from "react";
import { useGLTF } from "@/lib/three/gltfLoader";
import { MODEL } from "@/viewport/models/modelUrls";
import { isCranePortRole, isRailInOutRole, type ConveyorTurn } from "@/types/layout";
import { buildConveyorGhost } from "@/viewport/editor/ghostModels";
import { railInOutModel, railInOutUrl } from "@/models/Conveyor/glbConveyors";
import { buildCraneConveyor } from "@/models/Conveyor/craneConveyorModel";
import { CRANE_CONVEYOR } from "@/constants/craneConveyor";
import { railConditionUrl } from "@/constants/modelAssets";
import { translucentClone } from "@/lib/three/translucentClone";
import { useSceneStore } from "@/stores/useSceneStore";

export default function ConveyorGhost({ turn = "straight" }: { turn?: ConveyorTurn }) {
  const role = useSceneStore((state) => state.pending === "conveyor" ? state.pendingPreset?.conveyorRole : undefined);
  if (turn === "straight" && isCranePortRole(role) && railConditionUrl) return <CranePortGhost url={railConditionUrl} />;
  if (turn === "straight" && isRailInOutRole(role) && railInOutUrl) return <RailInOutGhost url={railInOutUrl} />;
  return <RailGhost turn={turn} />;
}

function RailGhost({ turn }: { turn: ConveyorTurn }) {
  const { scene: rail } = useGLTF(MODEL.rail);
  const ghost = useMemo(() => buildConveyorGhost(turn, rail), [turn, rail]);
  useEffect(() => ghost.dispose, [ghost]);
  return <primitive object={ghost.model} dispose={null} />;
}

function RailInOutGhost({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const ghost = useMemo(() => translucentClone(railInOutModel(scene)), [scene]);
  useEffect(() => ghost.dispose, [ghost]);
  return <primitive object={ghost.model} dispose={null} />;
}

function CranePortGhost({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const ghost = useMemo(() => translucentClone(buildCraneConveyor(scene, CRANE_CONVEYOR.defaultLength)), [scene]);
  useEffect(() => ghost.dispose, [ghost]);
  return <primitive object={ghost.model} dispose={null} />;
}

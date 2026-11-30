import { useEffect, useMemo } from "react";
import { useGLTF } from "@/lib/three/gltfLoader";
import { MODEL } from "@/viewport/models/modelUrls";
import { isRailInOutRole, type ConveyorTurn } from "@/types/layout";
import { buildConveyorGhost } from "@/viewport/editor/ghostModels";
import { railInOutUrl } from "@/models/Conveyor/glbConveyors";
import { buildInOutConveyor } from "@/models/Conveyor/inOutConveyorModel";
import { RAIL_IN_OUT_CONVEYOR } from "@/constants/railInOutConveyor";
import { translucentClone } from "@/lib/three/translucentClone";
import { useSceneStore } from "@/stores/useSceneStore";

export default function ConveyorGhost({ turn = "straight" }: { turn?: ConveyorTurn }) {
  const role = useSceneStore((state) => state.pending === "conveyor" ? state.pendingPreset?.conveyorRole : undefined);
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
  const ghost = useMemo(() => translucentClone(buildInOutConveyor(scene, RAIL_IN_OUT_CONVEYOR.defaultLength)), [scene]);
  useEffect(() => ghost.dispose, [ghost]);
  return <primitive object={ghost.model} dispose={null} />;
}

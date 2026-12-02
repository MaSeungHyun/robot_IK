import { useEffect, useMemo } from "react";
import { useGLTF } from "@/lib/three/gltfLoader";
import { MODEL } from "@/viewport/models/modelUrls";
import { isRailInOutRole, type ConveyorTurn } from "@/types/layout";
import { buildConveyorGhost } from "@/viewport/editor/ghostModels";
import { railInOutUrl } from "@/models/Conveyor/glbConveyors";
import { buildInOutConveyor } from "@/models/Conveyor/inOutConveyorModel";
import { RAIL_IN_OUT_CONVEYOR } from "@/constants/railInOutConveyor";
import { translucentClone } from "@/lib/three/translucentClone";
import { serverAssetModelUrl } from "@/domain/server/serverAssetUrl";
import { useSceneStore } from "@/stores/useSceneStore";

export default function ConveyorGhost({ turn = "straight" }: { turn?: ConveyorTurn }) {
  const role = useSceneStore((state) => state.pending === "conveyor" ? state.pendingPreset?.conveyorRole : undefined);
  const downloaded = useSceneStore((state) => state.pending === "conveyor" ? serverAssetModelUrl(state.pendingPreset?.serverAsset) : undefined);
  const inOutUrl = downloaded ?? railInOutUrl;
  if (turn === "straight" && isRailInOutRole(role) && inOutUrl) return <RailInOutGhost url={inOutUrl} />;
  return <RailGhost turn={turn} url={downloaded ?? MODEL.rail} />;
}

function RailGhost({ turn, url }: { turn: ConveyorTurn; url: string }) {
  const { scene: rail } = useGLTF(url);
  const ghost = useMemo(() => buildConveyorGhost(turn, rail, url), [turn, rail, url]);
  useEffect(() => ghost.dispose, [ghost]);
  return <primitive object={ghost.model} dispose={null} />;
}

function RailInOutGhost({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const ghost = useMemo(() => translucentClone(buildInOutConveyor(scene, RAIL_IN_OUT_CONVEYOR.defaultLength)), [scene]);
  useEffect(() => ghost.dispose, [ghost]);
  return <primitive object={ghost.model} dispose={null} />;
}

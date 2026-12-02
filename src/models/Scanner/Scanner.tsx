import { useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@/lib/three/gltfLoader";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { scanTunnelUrl as scannerUrl } from "@/constants/modelAssets";
import { SCANNER_CONFIG } from "@/constants/scanner";
import type { ScannerInspection } from "@/domain/scanner/ScannerInspection";
import type { SceneEquipment } from "@/types/layout";
import type { ScanResult } from "@/types/scanner";
import { createScannerModel } from "@/models/Scanner/scannerModel";
import { useServerAssetModelUrl } from "@/domain/server/serverAssetUrl";
import { usePublishServerAssetBounds } from "@/domain/server/usePublishServerAssetBounds";
import { useSceneStore } from "@/stores/useSceneStore";

type Props = { entity: SceneEquipment; inspection?: ScannerInspection };

export default function Scanner({ entity, inspection }: Props) {
  // 이 프로젝트에 받은 서버 스캐너면 그 GLB (같은 ScanTunnel 구조). 아직 안 받았으면 기본 모델
  const serverAsset = useSceneStore((state) => state.settings[entity.id]?.serverAsset);
  const downloaded = useServerAssetModelUrl(serverAsset);
  const { scene } = useGLTF(downloaded ?? scannerUrl);
  const scanner = useMemo(() => createScannerModel(scene), [scene]);
  usePublishServerAssetBounds(downloaded ? serverAsset : undefined, scanner.model);
  const lastResult = useRef<ScanResult | null>(null);
  const colors = useRef<Record<ScanResult, string>>({ safe: "", fault: "" });

  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    colors.current = {
      safe: style.getPropertyValue(SCANNER_CONFIG.safeToken).trim(),
      fault: style.getPropertyValue(SCANNER_CONFIG.faultToken).trim(),
    };
    if (!colors.current.safe || !colors.current.fault) throw new Error("safe/fault 테마 색상을 확인해 주세요.");

    return () => scanner.dispose();
  }, [scanner]);

  useEffect(() => {
    if (!inspection) return;

    const point = scanner.localPoint.clone().applyAxisAngle(new Vector3(0, 1, 0), entity.yaw);
    point.x += entity.x;
    point.z += entity.z;

    return inspection.register(entity.id, {
      point,
      normal: new Vector3(Math.sin(entity.yaw), 0, Math.cos(entity.yaw)),
      halfWidth: scanner.halfWidth,
      floor: 0,
    });
  }, [inspection, entity.id, entity.x, entity.z, entity.yaw, scanner]);

  useFrame(() => {
    const result = inspection?.getSignal(entity.id) ?? null;
    if (lastResult.current === result) return;

    scanner.setSignal(result, colors.current);
    lastResult.current = result;
  });

  return <primitive object={scanner.model} dispose={null} />;
}

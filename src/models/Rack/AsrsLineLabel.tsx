import { useEffect, useMemo } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import { ASRS_DEFAULTS as A } from "@/constants/asrsRack";
import type { AsrsFrame } from "@/domain/rack/asrsLayout";

function labelTexture(text: string, aspect: number) {
  const width = 768;
  const height = Math.max(64, Math.round(width / Math.max(0.2, aspect)));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d")!;
  g.clearRect(0, 0, width, height);
  if (text) {
    g.fillStyle = A.signTextColor;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const family = "system-ui, 'Malgun Gothic', 'Noto Sans KR', sans-serif";
    let size = Math.floor(height * 0.82);
    g.font = "700 " + size + "px " + family;
    const maxWidth = width * 0.86;
    const maxHeight = height * 0.86;
    while (size > 48 && (g.measureText(text).width > maxWidth || size * 1.15 > maxHeight)) {
      size -= 8;
      g.font = "700 " + size + "px " + family;
    }
    g.fillText(text, width / 2, height / 2 + 8);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function SignBoard({ texture, frame, endZ, width, height }: { texture: CanvasTexture; frame: AsrsFrame; endZ: number; width: number; height: number }) {
  const midX = (frame.front + frame.back) / 2;
  const y = frame.height + A.lidThickness - A.signTopGap - height / 2;
  const midZ = (frame.minZ + frame.maxZ) / 2;
  const outward = endZ >= midZ ? 1 : -1;
  const z = endZ + outward * (A.postSize / 2 + A.signOffset + A.signThickness / 2);
  const face = A.signThickness / 2 + A.signOffset;
  return (
    <group position={[midX, y, z]}>
      <mesh>
        <boxGeometry args={[width, height, A.signThickness]} />
        <meshStandardMaterial color={A.signColor} metalness={A.signMetalness} roughness={A.signRoughness} />
      </mesh>
      <mesh position={[0, 0, outward * face]} rotation={[0, outward < 0 ? Math.PI : 0, 0]} userData={{ noOutline: true }}>
        <planeGeometry args={[width * 0.9, height * 0.88]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** 랙 길이 방향 양 끝(±Z) 짧은 면에 붙는 세로형 라인 표시 간판. 너비는 끝면 전체, 상단은 뚜껑보다 약간 아래. */
export default function AsrsLineLabel({ text, frame }: { text: string; frame: AsrsFrame }) {
  const width = Math.max(0.2, frame.front - frame.back);
  const lidTop = frame.height + A.lidThickness;
  const maxHeight = Math.max(0.4, lidTop - A.signTopGap - 0.05);
  const height = Math.min(maxHeight, Math.max(A.signHeight, width * 1.15));
  const texture = useMemo(() => labelTexture(text, width / height), [text, width, height]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <group>
      <SignBoard texture={texture} frame={frame} endZ={frame.maxZ} width={width} height={height} />
      <SignBoard texture={texture} frame={frame} endZ={frame.minZ} width={width} height={height} />
    </group>
  );
}

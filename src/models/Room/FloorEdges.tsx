import { useMemo } from "react";
import { EdgesGeometry, LineBasicMaterial, PlaneGeometry, type BufferGeometry } from "three";
import { useDeferredDispose } from "@/lib/three/useDeferredDispose";

/** 바닥 외곽선 색 (일반 / 배치 미리보기). */
export const FLOOR_EDGE_COLOR = "#87979d";
export const FLOOR_EDGE_PREVIEW_COLOR = "#02dfef";
/** 면 사이 각도가 이 값(도)보다 크면 모서리로 그린다 (drei Edges 기본값과 동일). */
const FLOOR_EDGE_THRESHOLD_DEG = 15;

const noRaycast = () => {};

/**
 * Floor outline as a plain LineSegments with geometry/material owned here. drei `<Edges>` (LineSegments2) disposes
 * its geometry in an effect cleanup and replaces the instance buffers after the first draw; under WebGPU the
 * render object kept drawing the destroyed buffer, which invalidated the whole canvas submit every frame.
 * `geometry`: the floor's own geometry; omitted = a width x depth plane.
 */
export default function FloorEdges({ geometry, width, depth, color }: { geometry?: BufferGeometry; width: number; depth: number; color: string }) {
  const edges = useMemo(() => new EdgesGeometry(geometry ?? new PlaneGeometry(width, depth), FLOOR_EDGE_THRESHOLD_DEG), [geometry, width, depth]);
  const material = useMemo(() => new LineBasicMaterial({ color }), [color]);
  useDeferredDispose(edges);
  useDeferredDispose(material);
  return <lineSegments geometry={edges} material={material} raycast={noRaycast} />;
}
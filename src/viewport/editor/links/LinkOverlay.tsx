import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { QuadraticBezierCurve3, Vector3, type Group } from "three";
import { OVERLAY_LAYER, assignOverlayLayer } from "@/viewport/overlayLayer";
import { useShallow } from "zustand/react/shallow";
import { selectedIds, useSceneStore } from "@/stores/useSceneStore";
import { useLinkModeStore } from "@/stores/useLinkModeStore";
import { LINKABLE_KINDS, type SceneLink } from "@/types/links";
import { linkOwner, mountedCarrier, resolveOwnedLink } from "@/viewport/editor/links/linkOwners";
import type { SceneEquipment } from "@/types/layout";
import { isSelectionClick } from "@/viewport/selection/isSelectionClick";
import {
  LINK_ACTIVE_COLOR,
  LINK_COLOR,
  LINK_PATH_OPACITY,
  LINK_PATH_OPACITY_DIM,
  LINK_PATH_OPACITY_EMPHASIZED,
  LINK_PATH_WIDTH,
  LINK_PATH_WIDTH_ACTIVE,
  LINK_PATH_WIDTH_SELECTED,
  linkPoint,
} from "@/viewport/editor/links/linkPoints";
import LinkMarkers from "@/viewport/editor/links/LinkMarkers";
import { LINK_FLOW_TIME } from "@/viewport/editor/links/linkFlow";
import { useLinkFlowRibbon } from "@/viewport/editor/links/useLinkFlowRibbon";

const PATH_Y = 0.05;

/**
 * Edit-mode only (mounted by SceneEditor, so hidden while a run plays): in link mode, floor link
 * paths and the interaction-point markers of linkable equipment, valid partners highlighted.
 * Link mode가 꺼져 있으면 바닥 경로와 마크를 모두 그리지 않는다.
 */
export default function LinkOverlay() {
  const { objects, links, settings } = useSceneStore(useShallow((s) => ({ objects: s.objects, links: s.links, settings: s.settings })));
  // `links` is in this snapshot so mark/path state (linked set, path list) updates as soon as a link is added or removed.
  const scene = useMemo(() => ({ objects, settings, links }), [objects, settings, links]);
  const { active, source, selectedLink } = useLinkModeStore(
    useShallow((s) => ({ active: s.active, source: s.source, selectedLink: s.selectedLink })),
  );
  // Every selected object (multi-select included); joined so the selector result is a stable string.
  const selectedKey = useSceneStore((s) => selectedIds(s).join("|"));
  const selected = useMemo(() => new Set(selectedKey ? selectedKey.split("|") : []), [selectedKey]);
  const byId = useMemo(() => new Map(objects.map((o) => [o.id, o])), [objects]);
  const sourceObject = source ? byId.get(source) : undefined;
  // 기준 오브젝트: 링크 모드에서 소스를 고르면 소스 기준, 그 외에는 현재 선택 기준.
  const anchors = useMemo(() => (active && source ? new Set([source]) : selected), [active, source, selected]);
  // Link mode: badges of objects already linked to the source (or, before a source is picked, to the selection) turn orange.
  const linked = useMemo(() => {
    const out = new Set<string>();
    if (!anchors.size) return out;
    for (const link of links) {
      const ends = [[link.from, linkOwner(link.from, scene)], [link.to, linkOwner(link.to, scene)]] as const;
      const hit = (i: 0 | 1) => anchors.has(ends[i][0]) || anchors.has(ends[i][1]);
      if (hit(0)) { out.add(ends[1][0]); out.add(ends[1][1]); }
      if (hit(1)) { out.add(ends[0][0]); out.add(ends[0][1]); }
    }
    for (const id of anchors) out.delete(id);
    return out;
  }, [links, scene, anchors]);
  // One uniform write per frame drives every link's flowing light.
  useFrame((_, delta) => { LINK_FLOW_TIME.value = (LINK_FLOW_TIME.value + Math.min(delta, 0.1)) % 1000; });
  const root = useRef<Group>(null);
  const camera = useThree((state) => state.camera);
  // Keep the camera in the overlay layer so the badges stay pickable, and restamp children
  // (link mode toggles markers on and off) after each commit.
  useLayoutEffect(() => {
    camera.layers.enable(OVERLAY_LAYER);
    assignOverlayLayer(root.current);
  });
  useLinkModePicking(active);

  return (
    <group ref={root}>
      {active && links.map((link) => {
        // Links of a mounted pallet are drawn from/to its AMR; its own pickup link (AMR -> that pallet) is hidden.
        const fromId = linkOwner(link.from, scene), toId = linkOwner(link.to, scene);
        const from = byId.get(fromId), to = byId.get(toId);
        if (!from || !to || fromId === toId) return null;
        const touches = anchors.has(link.from) || anchors.has(link.to) || anchors.has(fromId) || anchors.has(toId);
        return <LinkPath key={link.id} link={link} from={from} to={to} selected={selectedLink === link.id} dim={anchors.size > 0 && !touches} active={touches} />;
      })}
      {active && (
        <LinkMarkers
          markers={objects
            .filter((o) => LINKABLE_KINDS.has(o.kind) && !mountedCarrier(o.id, scene))
            .map((o) => ({
              object: o,
              isSource: o.id === source,
              valid: sourceObject ? o.id !== sourceObject.id && resolveOwnedLink(sourceObject, o, scene) !== null : true,
              picking: !!sourceObject,
              linked: linked.has(o.id),
            }))}
        />
      )}
    </group>
  );
}


/** R3F raycaster defaults to layer 0, but link marks/paths live only on OVERLAY_LAYER. In link mode, layer 0 is
 *  turned off so equipment meshes cannot be picked; only markers and link paths receive clicks. */
function useLinkModePicking(active: boolean) {
  const raycaster = useThree((state) => state.raycaster);
  useLayoutEffect(() => {
    raycaster.layers.enable(OVERLAY_LAYER);
    if (active) raycaster.layers.disable(0);
    else raycaster.layers.enable(0);
    return () => {
      raycaster.layers.enable(0);
      raycaster.layers.enable(OVERLAY_LAYER);
    };
  }, [active, raycaster]);
  useEffect(() => {
    if (active) useSceneStore.getState().select(null);
  }, [active]);
}

/** `active`: 선택 오브젝트에 닿는 경로. 주황이고 불투명하며 더 굵다. 선택된 경로는 그보다 더 굵다. */
function LinkPath({ link, from, to, selected, dim, active }: { link: SceneLink; from: SceneEquipment; to: SceneEquipment; selected: boolean; dim: boolean; active: boolean }) {
  const points = useMemo(() => {
    const a = linkPoint(from), b = linkPoint(to);
    const start = new Vector3(a.x, PATH_Y, a.z), end = new Vector3(b.x, PATH_Y, b.z);
    // Slight sideways bend so opposite or parallel links stay distinguishable.
    const mid = start.clone().lerp(end, 0.5), d = end.clone().sub(start);
    const control = mid.add(new Vector3(-d.z, 0, d.x).multiplyScalar(0.12));
    return new QuadraticBezierCurve3(start, control, end).getPoints(24);
  }, [from, to]);
  const arrow = useMemo(() => {
    const i = Math.floor(points.length / 2), p = points[i], q = points[i + 1] ?? p;
    return { position: p, yaw: Math.atan2(q.x - p.x, q.z - p.z) };
  }, [points]);
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (!isSelectionClick(event)) return;
    event.stopPropagation();
    useLinkModeStore.getState().selectLink(link.id);
  };
  const width = selected ? LINK_PATH_WIDTH_SELECTED : active ? LINK_PATH_WIDTH_ACTIVE : LINK_PATH_WIDTH;
  const color = active || selected ? LINK_ACTIVE_COLOR : LINK_COLOR;
  const opacity = selected || active ? LINK_PATH_OPACITY_EMPHASIZED : dim ? LINK_PATH_OPACITY_DIM : LINK_PATH_OPACITY;
  const { material, geometry } = useLinkFlowRibbon(points, width, color, opacity, selected);
  const arrowScale = selected ? 1.35 : active ? 1.2 : 1;
  return (
    <group>
      <mesh geometry={geometry} material={material} renderOrder={2} frustumCulled={false} onClick={select} />
      <mesh position={arrow.position} rotation={[Math.PI / 2, 0, -arrow.yaw]} scale={arrowScale} onClick={select}>
        <coneGeometry args={[0.07, 0.18, 12]} />
        <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

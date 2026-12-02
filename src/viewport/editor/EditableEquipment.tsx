import { TransformControls } from "@react-three/drei";
import { useEffect, useRef, useState } from "react";
import { useTransformControlsOverlay } from "@/viewport/useOverlayHelper";
import { useFrame } from "@react-three/fiber";
import type { TransformControls as TransformControlsImpl } from "three-stdlib";
import type { Group } from "three";
import type { ReactNode } from "react";
import type { SceneEquipment } from "@/types/layout";
import { selectedIds, useSceneStore } from "@/stores/useSceneStore";
import { useShallow } from "zustand/react/shallow";
import { SIMULATOR_CONFIG } from "@/constants/simulatorLayout";
import { TRANSFORM_CONTROLS_SIZE } from "@/constants/viewport";
import { isSelectionClick } from "@/viewport/selection/isSelectionClick";
import { isBlockedByTransformGizmo, nextEquipmentIdAlongRay } from "@/viewport/selection/selectAlongRay";
import { editableGroups } from "@/viewport/editor/editableRegistry";
import { useModalTransformStore } from "@/stores/useModalTransformStore";
import { useLivePoseStore } from "@/stores/useLivePoseStore";
import { useLinkModeStore } from "@/stores/useLinkModeStore";
import { useAgvPathStore } from "@/stores/useAgvPathStore";
import { LINKABLE_KINDS } from "@/types/links";
import DropInGroup from "@/viewport/editor/DropInGroup";
import { useRotateReadout } from "@/viewport/editor/useRotateReadout";
import { snapLine } from "@/domain/conveyor/conveyorSnap";
import { palletBaseY, palletPedestalPose, robotElevation } from "@/domain/layout/robotPedestals";

export default function EditableEquipment({
  entity,
  children,
}: {
  entity: SceneEquipment;
  children: ReactNode;
}) {
  const { active, editing, tool, updatePose, selectInViewport } = useSceneStore(
    useShallow((s) => ({
      // Multi-select: GroupTransform owns the gizmo (pivot at the selection centre).
      active: s.selected === entity.id && s.editing && selectedIds(s).length < 2,
      editing: s.editing,
      tool: s.selected === entity.id ? s.tool : ("translate" as const),
      updatePose: s.updatePose,
      selectInViewport: s.selectInViewport,
    })),
  );
  const pose = entity;
  const pedestal = useSceneStore((s) => (entity.kind === "robot" ? s.settings[entity.id]?.robotPedestal : undefined));
  // A fixed pallet dropped onto a robot pedestal stands on its top face (same rule as the simulator).
  const palletY = useSceneStore((s) => (entity.kind === "pallet" ? palletBaseY(entity, s.objects, s.settings, entity.id) : 0));
  // "x,z" of the pedestal pallet_point the pallet snaps to (string keeps the selector stable), else "".
  const palletSnap = useSceneStore((s) => {
    const at = entity.kind === "pallet" ? palletPedestalPose(entity, s.objects, s.settings, entity.id) : null;
    return at ? `${at.x},${at.z}` : "";
  });
  const [snapX, snapZ] = palletSnap ? palletSnap.split(",").map(Number) : [undefined, undefined];
  const [object, setObject] = useState<Group | null>(null);
  const modal = useModalTransformStore((s) => s.session?.id === entity.id);
  const linking = useLinkModeStore((s) => s.active);
  const gizmo = useRef<TransformControlsImpl>(null);
  const cancelled = useRef(false);
  const rotateReadout = useRotateReadout();
  const gizmoShown = !!object && active && !modal && !linking && tool !== "select";
  useTransformControlsOverlay(gizmo);
  // Esc during a gizmo drag: put the object back and end the drag (dragging=false re-enables
  // the orbit controls through drei's dragging-changed listener).
  useEffect(() => {
    if (!gizmoShown) return;
    const key = (event: KeyboardEvent) => {
      // dragging/pointerUp are runtime-public but typed private in three-stdlib.
      const controls = gizmo.current as unknown as { dragging: boolean; reset: () => void; pointerUp: (pointer: { button: number }) => void } | null;
      if (event.key !== "Escape" || !controls?.dragging) return;
      event.preventDefault();
      event.stopPropagation();
      cancelled.current = true;
      controls.reset();
      controls.pointerUp({ button: 0 });
      cancelled.current = false;
      rotateReadout.end();
      useLivePoseStore.getState().clear(entity.id);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
    // rotateReadout is rebuilt each render but only touches refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gizmoShown, entity.id]);
  // A pallet mounted on an AMR rides its deck while the AMR is moved live (gizmo, modal G/R,
  // group transform): copy the carrier group's pose every frame unless the pallet itself is selected.
  const mountedOn = useSceneStore((s) => (entity.kind === "pallet" ? s.settings[entity.id]?.mountedOn : undefined));
  useFrame(() => {
    if (!object || !mountedOn) return;
    const carrier = editableGroups.get(mountedOn);
    if (!carrier) return;
    const scene = useSceneStore.getState();
    if (selectedIds(scene).includes(entity.id)) return;
    if (object.position.x === carrier.position.x && object.position.z === carrier.position.z && object.quaternion.equals(carrier.quaternion)) return;
    object.position.set(carrier.position.x, object.position.y, carrier.position.z);
    object.quaternion.copy(carrier.quaternion);
    object.updateMatrixWorld(true);
  }, -1);
  useEffect(() => {
    if (!object) return;
    editableGroups.set(entity.id, object);
    return () => {
      if (editableGroups.get(entity.id) === object) editableGroups.delete(entity.id);
    };
  }, [entity.id, object]);
  return (
    <>
      <group
        ref={setObject}
        userData={{ sceneId: entity.id }}
        position={[snapX ?? pose.x, entity.kind === "pallet" ? palletY || (entity.elevation ?? 0) : robotElevation(entity, pedestal), snapZ ?? pose.z]}
        rotation={[0, pose.yaw, 0]}
        onClick={(event) => {
          if (!isSelectionClick(event, true) || !editing || useSceneStore.getState().pending) return;
          // AGV 경로 그리기 중에는 다른 설비 선택을 막고, 바닥 클릭으로만 점을 찍는다.
          if (useAgvPathStore.getState().drawingFor) {
            event.stopPropagation();
            return;
          }
          if (useLinkModeStore.getState().active) {
            // Link mode: equipment meshes do not select or pick a link end.
            // Marks (OVERLAY_LAYER) and link paths receive the click instead; floors/walls let it through.
            if (!LINKABLE_KINDS.has(entity.kind)) return;
            event.stopPropagation();
            return;
          }
          {
            event.stopPropagation();
            // A click on a transform gizmo must not cycle the selection behind it.
            if (isBlockedByTransformGizmo(event)) return;
            const e = event.nativeEvent;
            if (e.shiftKey || e.ctrlKey || e.metaKey) useSceneStore.getState().toggleSelect(entity.id);
            else selectInViewport(nextEquipmentIdAlongRay(event, entity.id));
          }
        }}
      >
        <DropInGroup id={entity.id}>{children}</DropInGroup>
      </group>
      {object && gizmoShown && rotateReadout.readout}
      {object && gizmoShown && (
        <TransformControls
          ref={gizmo}
          object={object}
          mode={tool}
          translationSnap={SIMULATOR_CONFIG.snap}
          rotationSnap={Math.PI / 12}
          showX={tool === "translate"}
          showY={tool === "rotate"}
          showZ={tool === "translate"}
          size={TRANSFORM_CONTROLS_SIZE}
          onMouseDown={() => {
            if (tool === "rotate") rotateReadout.begin(object);
          }}
          onObjectChange={() => {
            // Live line snap: a conveyor/scanner end jumps onto a nearby free end while dragging (release keeps it).
            if (entity.kind === "conveyor" || entity.kind === "scanner") {
              const s = useSceneStore.getState(), current = s.objects.find((o) => o.id === entity.id);
              if (current) {
                const snapped = snapLine({ ...current, x: object.position.x, z: object.position.z, yaw: object.rotation.y }, s.objects);
                object.position.x = snapped.x;
                object.position.z = snapped.z;
                object.rotation.y = snapped.yaw;
              }
            }
            if (tool === "rotate") rotateReadout.update(object);
            if (entity.kind === "robot") useLivePoseStore.getState().set(entity.id, object.position.x, object.position.z);
          }}
          onMouseUp={() => {
            rotateReadout.end();
            if (cancelled.current) return;
            updatePose(entity.id, {
              x: object.position.x,
              z: object.position.z,
              yaw: object.rotation.y,
            });
            useLivePoseStore.getState().clear(entity.id);
          }}
        />
      )}
    </>
  );
}

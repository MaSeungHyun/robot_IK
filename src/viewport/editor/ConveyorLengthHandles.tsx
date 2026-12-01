import { Html } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import { useOverlayHelper } from "@/viewport/useOverlayHelper";
import { Plane, Raycaster, Vector2, Vector3, type Camera, type Group } from "three";
import { CONVEYOR_LAYOUT } from "@/constants/conveyorLayoutConfig";
import { snapRailInOutLength } from "@/constants/railInOutConveyor";
import { beltLength, beltLocalPoint, isStraightBelt } from "@/domain/conveyor/conveyorLayout";
import { previewInOutConveyor } from "@/models/Conveyor/inOutConveyorModel";
import { clearConveyorLengthPreview, setConveyorLengthPreview } from "@/stores/conveyorLengthPreview";
import { useSceneStore } from "@/stores/useSceneStore";
import { isRailInOutRole, type ConveyorRole, type SceneEquipment } from "@/types/layout";
import { editableGroups } from "@/viewport/editor/editableRegistry";

const FLOOR = new Plane(new Vector3(0, 1, 0), 0);
const NDC = new Vector2();
const RAY = new Raycaster();
const HIT = new Vector3();
const HANDLE_COLOR = "#02dfef";
const HANDLE_HOVER = "#7cf4ff";
const HANDLE_ACTIVE = "#ffffff";

type End = "start" | "end";

function floorPoint(event: PointerEvent, camera: Camera, canvas: HTMLCanvasElement) {
  const rect = canvas.getBoundingClientRect();
  NDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  NDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  RAY.setFromCamera(NDC, camera);
  return RAY.ray.intersectPlane(FLOOR, HIT) ? HIT : null;
}

function axisDir(yaw: number) {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

/** Selected straight belts that store a length: inbound/outbound/ship, or any belt with conveyorLength. */
export function supportsConveyorLength(entity: SceneEquipment, role: string | undefined) {
  if (!isStraightBelt(entity)) return false;
  return isRailInOutRole(role as ConveyorRole) || (entity.conveyorLength != null && entity.conveyorLength > 0);
}

type DragHold = {
  end: End;
  fixedX: number;
  fixedZ: number;
  dirX: number;
  dirZ: number;
  length: number;
  x: number;
  z: number;
};

/**
 * End-handle drag: the opposite end stays fixed, length (1 m snap) and centre (x, z) update together.
 * During the drag, only Three.js transforms, the length label, and a lightweight inspector preview
 * are updated (no Zustand `objects` writes). OrbitControls are disabled; one undo step is committed on pointer up.
 */
export default function ConveyorLengthHandles({ entity }: { entity: SceneEquipment }) {
  const role = useSceneStore((state) => state.settings[entity.id]?.conveyorRole);
  const selected = useSceneStore((state) => state.editing && state.selected === entity.id);
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const getThree = useThree((state) => state.get);
  const [hover, setHover] = useState<End | null>(null);
  const [activeEnd, setActiveEnd] = useState<End | null>(null);
  const holdRef = useRef<DragHold | null>(null);
  const previewRef = useRef({ length: 0, x: 0, z: 0 });
  const rafRef = useRef(0);
  const pendingRef = useRef<PointerEvent | null>(null);
  const startHandle = useRef<Group>(null);
  const endHandle = useRef<Group>(null);
  const root = useRef<Group>(null);
  useOverlayHelper(root);
  const labelRef = useRef<HTMLDivElement>(null);
  const listenersRef = useRef<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void; key: (e: KeyboardEvent) => void; controls?: { enabled: boolean }; wasEnabled?: boolean; cursor?: string } | null>(null);

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const bound = listenersRef.current;
    listenersRef.current = null;
    const hold = holdRef.current;
    holdRef.current = null;
    if (hold) {
      const group = editableGroups.get(entity.id);
      if (group) {
        group.position.x = hold.x;
        group.position.z = hold.z;
      }
      previewInOutConveyor(entity.id, hold.length);
      clearConveyorLengthPreview(entity.id);
    }
    if (!bound) return;
    window.removeEventListener("pointermove", bound.move);
    window.removeEventListener("pointerup", bound.up);
    window.removeEventListener("pointercancel", bound.up);
    window.removeEventListener("keydown", bound.key, true);
    if (bound.controls) bound.controls.enabled = bound.wasEnabled ?? true;
    if (bound.cursor !== undefined) gl.domElement.style.cursor = bound.cursor;
  }, [entity.id, gl]);

  const length = beltLength(entity);
  const start = beltLocalPoint(entity, 0);
  const end = beltLocalPoint(entity, length);
  const height = CONVEYOR_LAYOUT.height + 0.04;

  const applyVisual = (nextLength: number, x: number, z: number) => {
    const group = editableGroups.get(entity.id);
    if (group) {
      group.position.x = x;
      group.position.z = z;
    }
    previewInOutConveyor(entity.id, nextLength);
    setConveyorLengthPreview(entity.id, nextLength);
    const half = nextLength / 2;
    if (startHandle.current) startHandle.current.position.z = -half;
    if (endHandle.current) endHandle.current.position.z = half;
    if (labelRef.current) labelRef.current.textContent = `${nextLength} m`;
  };

  const restoreVisual = (hold: DragHold) => {
    applyVisual(hold.length, hold.x, hold.z);
  };

  const detach = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    pendingRef.current = null;
    const bound = listenersRef.current;
    listenersRef.current = null;
    if (!bound) return;
    window.removeEventListener("pointermove", bound.move);
    window.removeEventListener("pointerup", bound.up);
    window.removeEventListener("pointercancel", bound.up);
    window.removeEventListener("keydown", bound.key, true);
    if (bound.controls) bound.controls.enabled = bound.wasEnabled ?? true;
    if (bound.cursor !== undefined) gl.domElement.style.cursor = bound.cursor;
  };

  const finish = (mode: "commit" | "cancel", event?: PointerEvent) => {
    const hold = holdRef.current;
    holdRef.current = null;
    detach();
    if (!hold) {
      clearConveyorLengthPreview(entity.id);
      setActiveEnd(null);
      return;
    }
    if (mode === "cancel") {
      restoreVisual(hold);
      clearConveyorLengthPreview(entity.id);
      setActiveEnd(null);
      return;
    }
    const point = event ? floorPoint(event, camera, gl.domElement) : null;
    let nextLength = previewRef.current.length;
    let x = previewRef.current.x;
    let z = previewRef.current.z;
    if (point) {
      const along = hold.end === "end"
        ? (point.x - hold.fixedX) * hold.dirX + (point.z - hold.fixedZ) * hold.dirZ
        : (hold.fixedX - point.x) * hold.dirX + (hold.fixedZ - point.z) * hold.dirZ;
      nextLength = snapRailInOutLength(along);
      const half = nextLength / 2;
      x = hold.end === "end" ? hold.fixedX + hold.dirX * half : hold.fixedX - hold.dirX * half;
      z = hold.end === "end" ? hold.fixedZ + hold.dirZ * half : hold.fixedZ - hold.dirZ * half;
      applyVisual(nextLength, x, z);
    }
    useSceneStore.getState().updateConveyorSpan(entity.id, nextLength, { x, z }, "commit");
    clearConveyorLengthPreview(entity.id);
    setActiveEnd(null);
  };

  const previewFromEvent = (event: PointerEvent) => {
    const hold = holdRef.current;
    if (!hold) return;
    const point = floorPoint(event, camera, gl.domElement);
    if (!point) return;
    const along = hold.end === "end"
      ? (point.x - hold.fixedX) * hold.dirX + (point.z - hold.fixedZ) * hold.dirZ
      : (hold.fixedX - point.x) * hold.dirX + (hold.fixedZ - point.z) * hold.dirZ;
    const nextLength = snapRailInOutLength(along);
    const half = nextLength / 2;
    const x = hold.end === "end" ? hold.fixedX + hold.dirX * half : hold.fixedX - hold.dirX * half;
    const z = hold.end === "end" ? hold.fixedZ + hold.dirZ * half : hold.fixedZ - hold.dirZ * half;
    const prev = previewRef.current;
    if (prev.length === nextLength && prev.x === x && prev.z === z) return;
    previewRef.current = { length: nextLength, x, z };
    applyVisual(nextLength, x, z);
  };

  const begin = (endName: End, event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    if (holdRef.current) finish("cancel");
    const dir = axisDir(entity.yaw);
    const c = Math.cos(entity.yaw), s = Math.sin(entity.yaw);
    const worldStart = { x: entity.x + start.x * c + start.z * s, z: entity.z - start.x * s + start.z * c };
    const worldEnd = { x: entity.x + end.x * c + end.z * s, z: entity.z - end.x * s + end.z * c };
    const fixed = endName === "end" ? worldStart : worldEnd;
    const hold: DragHold = {
      end: endName,
      fixedX: fixed.x,
      fixedZ: fixed.z,
      dirX: dir.x,
      dirZ: dir.z,
      length,
      x: entity.x,
      z: entity.z,
    };
    holdRef.current = hold;
    previewRef.current = { length, x: entity.x, z: entity.z };

    const canvas = gl.domElement;
    const controls = getThree().controls as { enabled: boolean } | null;
    const wasEnabled = controls?.enabled ?? true;
    if (controls) controls.enabled = false;
    const previousCursor = canvas.style.cursor;
    canvas.style.cursor = "ew-resize";

    const move = (pointer: PointerEvent) => {
      pendingRef.current = pointer;
      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        const next = pendingRef.current;
        pendingRef.current = null;
        if (next) previewFromEvent(next);
      });
    };
    const up = (pointer: PointerEvent) => finish("commit", pointer);
    const key = (keyboard: KeyboardEvent) => {
      if (keyboard.key !== "Escape") return;
      keyboard.preventDefault();
      keyboard.stopPropagation();
      finish("cancel");
    };
    listenersRef.current = { move, up, key, controls: controls ?? undefined, wasEnabled, cursor: previousCursor };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("keydown", key, true);
    setActiveEnd(endName);
  };

  if (!selected || !supportsConveyorLength(entity, role)) return null;

  const ends: { id: End; x: number; z: number; yaw: number; ref: typeof startHandle }[] = [
    { id: "start", ...start, ref: startHandle },
    { id: "end", ...end, ref: endHandle },
  ];

  return (
    <group ref={root} userData={{ noOutline: true }}>
      {ends.map((item) => {
        const active = activeEnd === item.id;
        const over = hover === item.id || active;
        const color = active ? HANDLE_ACTIVE : over ? HANDLE_HOVER : HANDLE_COLOR;
        return (
          <group key={item.id} ref={item.ref} position={[item.x, height, item.z]} rotation={[0, item.yaw, 0]}>
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              onPointerDown={(event) => begin(item.id, event)}
              onPointerOver={(event) => { event.stopPropagation(); setHover(item.id); document.body.style.cursor = "ew-resize"; }}
              onPointerOut={() => { setHover((current) => (current === item.id ? null : current)); if (!activeEnd) document.body.style.cursor = ""; }}
            >
              <cylinderGeometry args={[0.11, 0.11, 0.08, 18]} />
              <meshBasicMaterial color={color} transparent opacity={0.95} depthTest={false} toneMapped={false} fog={false} />
            </mesh>
            <mesh rotation={[0, 0, 0]} position={[0, 0, 0]} raycast={() => {}}>
              <boxGeometry args={[0.32, 0.045, 0.06]} />
              <meshBasicMaterial color={color} transparent opacity={0.95} depthTest={false} toneMapped={false} fog={false} />
            </mesh>
            {active && (
              <Html center sprite distanceFactor={8} style={{ pointerEvents: "none" }}>
                <div
                  ref={labelRef}
                  style={{
                    padding: "2px 8px",
                    borderRadius: 6,
                    background: "rgba(8,16,28,0.85)",
                    color: "#fff",
                    fontSize: 12,
                    fontVariantNumeric: "tabular-nums",
                    whiteSpace: "nowrap",
                    border: "1px solid rgba(2,223,239,0.6)",
                  }}
                >
                  {length.toFixed(0)} m
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}

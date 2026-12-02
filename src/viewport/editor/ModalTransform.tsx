import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments, Plane, Raycaster, Vector2, Vector3 } from "three";
import type { Ray } from "three";
import { SIMULATOR_CONFIG as C } from "@/constants/simulatorLayout";
import { useModalTransformStore } from "@/stores/useModalTransformStore";
import type { ModalAxis } from "@/stores/useModalTransformStore";
import { AXIS_COLOR } from "@/viewport/editor/axisColors";
import { useSceneStore } from "@/stores/useSceneStore";
import { editableGroups, lastPointer } from "@/viewport/editor/editableRegistry";
import { useLivePoseStore } from "@/stores/useLivePoseStore";
import { assignOverlayLayer } from "@/viewport/overlayLayer";
import { useRotateReadout } from "@/viewport/editor/useRotateReadout";
import { snapLine } from "@/domain/conveyor/conveyorSnap";
import { isImeKey, isTypingInField } from "@/lib/keyboard";

const ROTATION_STEP = Math.PI / 12; // same as the rotate gizmo's rotationSnap
const snap = (value: number, step: number) => Math.round(value / step) * step;
const GUIDE_EXTENT = 500;
const AXIS_DIR = { x: new Vector3(1, 0, 0), z: new Vector3(0, 0, 1) } as const;
/**
 * Parameter t of the point on the line `point + t·dir` closest to `ray` (null when the ray runs
 * along the line, e.g. looking straight down the axis). Works for perspective and ortho rays.
 */
function closestOnLine(ray: Ray, point: Vector3, dir: Vector3): number | null {
  const w = new Vector3().subVectors(ray.origin, point);
  const a = ray.direction.dot(ray.direction), b = ray.direction.dot(dir), c = dir.dot(dir);
  const d = ray.direction.dot(w), e = dir.dot(w);
  const denom = a * c - b * b;
  if (Math.abs(denom) < 1e-6) return null;
  return (a * e - b * d) / denom;
}

/** Long axis-colored guide through the G start position while an axis constraint is on. */
function AxisGuide({ axis, x, z }: { axis: Exclude<ModalAxis, null>; x: number; z: number }) {
  const line = useMemo(() => {
    const dir = AXIS_DIR[axis];
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([
      x - dir.x * GUIDE_EXTENT, 0.01, z - dir.z * GUIDE_EXTENT, x + dir.x * GUIDE_EXTENT, 0.01, z + dir.z * GUIDE_EXTENT,
    ], 3));
    const object = new LineSegments(geometry, new LineBasicMaterial({ color: AXIS_COLOR[axis], toneMapped: false, depthTest: false }));
    object.raycast = () => {};
    object.frustumCulled = false;
    object.renderOrder = 10;
    assignOverlayLayer(object);
    return object;
  }, [axis, x, z]);
  useEffect(() => () => { line.geometry.dispose(); (line.material as LineBasicMaterial).dispose(); }, [line]);
  return <primitive object={line} />;
}

/**
 * Drives an active G/R session: the object's group follows the cursor on the ground plane
 * (move, grid-snapped; Shift = free) or turns about Y towards it (rotate, 15° steps; Shift = free).
 * Left click confirms through updatePose (same snapping/undo as the gizmo); Esc / right click
 * restores the original pose (or removes a just-pasted copy). Camera controls are off meanwhile.
 */
export default function ModalTransform() {
  const gl = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera);
  const get = useThree((state) => state.get);
  const session = useModalTransformStore((state) => state.session);
  const rotateReadout = useRotateReadout();

  // Track the pointer at all times so a session can start right under it.
  useEffect(() => {
    const element = gl.domElement;
    const move = (event: PointerEvent) => {
      lastPointer.x = event.clientX;
      lastPointer.y = event.clientY;
      lastPointer.inside = true;
    };
    const leave = () => (lastPointer.inside = false);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerleave", leave);
    return () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerleave", leave);
    };
  }, [gl]);

  useEffect(() => {
    if (!session) return;
    const group = editableGroups.get(session.id);
    if (!group) {
      useModalTransformStore.getState().end();
      return;
    }
    const element = gl.domElement;
    const ray = new Raycaster(), mouse = new Vector2(), plane = new Plane(new Vector3(0, 1, 0), 0), hit = new Vector3();
    const ground = (x: number, y: number) => {
      const bounds = element.getBoundingClientRect();
      mouse.set(((x - bounds.left) / bounds.width) * 2 - 1, -((y - bounds.top) / bounds.height) * 2 + 1);
      ray.setFromCamera(mouse, camera);
      return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, z: hit.z } : null;
    };
    const { origin } = session;
    const robot = useSceneStore.getState().objects.find((object) => object.id === session.id)?.kind === "robot";
    // Live line snap for conveyors/scanners while moving/rotating (same snapLine as the confirm).
    const lineSnap = () => {
      const s = useSceneStore.getState(), current = s.objects.find((o) => o.id === session.id);
      if (!current || (current.kind !== "conveyor" && current.kind !== "scanner")) return;
      const snapped = snapLine({ ...current, x: group.position.x, z: group.position.z, yaw: group.rotation.y }, s.objects);
      group.position.set(snapped.x, group.position.y, snapped.z);
      group.rotation.y = snapped.yaw;
    };
    const start = lastPointer.inside ? ground(lastPointer.x, lastPointer.y) : null;
    if (session.mode === "rotate") rotateReadout.begin(group);
    // Move keeps the grab offset (a pasted copy jumps under the cursor); rotate measures from the center.
    const offset = start && !session.created ? { x: origin.x - start.x, z: origin.z - start.z } : { x: 0, z: 0 };
    const startAngle = start ? Math.atan2(start.x - origin.x, start.z - origin.z) : 0;
    const originPoint = new Vector3(origin.x, 0, origin.z);
    // Axis-constrained move: t along the axis line through the start position, relative to the
    // grab point (a pasted copy, like the free move, jumps under the cursor).
    const axisT = (x: number, y: number, axis: "x" | "z") => {
      ground(x, y); // aims `ray` at the pointer
      return closestOnLine(ray.ray, originPoint, AXIS_DIR[axis]);
    };
    const grabT = (axis: "x" | "z") =>
      lastPointerStart && !session.created ? axisT(lastPointerStart.x, lastPointerStart.y, axis) ?? 0 : 0;
    const lastPointerStart = lastPointer.inside ? { x: lastPointer.x, y: lastPointer.y } : null;
    let pointer = lastPointerStart ? { clientX: lastPointerStart.x, clientY: lastPointerStart.y, shiftKey: false } : null;

    const apply = (event: PointerEvent | { clientX: number; clientY: number; shiftKey: boolean }) => {
      applyRaw(event);
      lineSnap();
      if (session.mode === "rotate") rotateReadout.update(group);
    };
    const applyRaw = (event: PointerEvent | { clientX: number; clientY: number; shiftKey: boolean }) => {
        pointer = { clientX: event.clientX, clientY: event.clientY, shiftKey: event.shiftKey };
      const axis = useModalTransformStore.getState().axis;
      if (session.mode === "move" && axis) {
        const t = axisT(event.clientX, event.clientY, axis);
        if (t === null) return;
        const along = (axis === "x" ? origin.x : origin.z) + t - grabT(axis);
        const value = event.shiftKey ? along : snap(along, C.snap);
        group.position.set(axis === "x" ? value : origin.x, 0, axis === "z" ? value : origin.z);
        if (robot) useLivePoseStore.getState().set(session.id, group.position.x, group.position.z);
        return;
      }
      const point = ground(event.clientX, event.clientY);
      if (!point) return;
      if (session.mode === "move") {
        const x = point.x + offset.x, z = point.z + offset.z;
        group.position.set(event.shiftKey ? x : snap(x, C.snap), 0, event.shiftKey ? z : snap(z, C.snap));
        if (robot) useLivePoseStore.getState().set(session.id, group.position.x, group.position.z);
      } else {
        const delta = Math.atan2(point.x - origin.x, point.z - origin.z) - startAngle;
        const yaw = origin.yaw + delta;
        group.rotation.y = event.shiftKey ? yaw : snap(yaw, ROTATION_STEP);
      }
    };
    if (start) apply({ clientX: lastPointer.x, clientY: lastPointer.y, shiftKey: false });

    const restore = () => {
      group.position.set(origin.x, group.position.y, origin.z);
      group.rotation.y = origin.yaw;
    };
    const finish = (confirm: boolean) => {
      useModalTransformStore.getState().end();
      const scene = useSceneStore.getState();
      if (confirm) {
        scene.updatePose(session.id, { x: group.position.x, z: group.position.z, yaw: group.rotation.y });
        return;
      }
      restore();
      if (session.created) {
        // Undo the paste itself and drop it from redo, as if it never happened.
        scene.undo();
        useSceneStore.setState((state) => ({ future: state.future.slice(1) }));
      }
    };
    const down = (event: PointerEvent) => {
      // A press on the HUD (toolbar, panels) confirms the session but must still reach its
      // button; swallowing it made e.g. the Link button ignore the first click after G/paste.
      if (event.target !== canvas) {
        finish(true);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      // Swallow only the canvas click that follows this pointerdown (no select/deselect/placement).
      const click = (next: MouseEvent) => {
        if (next.target === canvas) next.stopPropagation();
        drop();
      };
      const drop = () => {
        window.removeEventListener("click", click, true);
        window.removeEventListener("pointerup", later, true);
      };
      // A drag never produces a click: drop the swallower right after the release instead of
      // leaving it armed (it used to eat the next HUD click within 1s).
      const later = () => window.setTimeout(drop, 0);
      window.addEventListener("click", click, true);
      window.addEventListener("pointerup", later, true);
      finish(event.button === 0);
    };
    const key = (event: KeyboardEvent) => {
      if (isImeKey(event)) return;
      const switchTo = event.code === "KeyR" ? "rotate" : event.code === "KeyG" ? "move" : null;
      if (switchTo && switchTo !== session.mode && !event.ctrlKey && !event.metaKey && !event.altKey) {
        // G <-> R: drop the uncommitted change and restart from the original pose in the other mode.
        event.preventDefault();
        event.stopPropagation();
        restore();
        useModalTransformStore.getState().begin({ ...session, mode: switchTo });
      } else if (session.mode === "move" && (event.code === "KeyX" || event.code === "KeyZ")
        && !event.ctrlKey && !event.metaKey && !event.altKey && !isTypingInField(event.target)) {
        // Blender-style: same key again frees the move, the other key switches axis.
        event.preventDefault();
        event.stopPropagation();
        const next = event.code === "KeyX" ? "x" : "z";
        const store = useModalTransformStore.getState();
        store.setAxis(store.axis === next ? null : next);
        if (pointer) apply(pointer);
        else group.position.set(origin.x, group.position.y, origin.z);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      } else if (event.key === "Enter") {
        event.preventDefault();
        finish(true);
      }
    };
    const menu = (event: MouseEvent) => event.preventDefault();
    const { controls: current, gl: renderer } = get();
    const controls = current as { enabled: boolean } | null;
    const canvas = renderer.domElement;
    const wasEnabled = controls?.enabled ?? true;
    if (controls) controls.enabled = false;
    const cursor = canvas.style.cursor;
    canvas.style.cursor = session.mode === "move" ? "move" : "grabbing";
    window.addEventListener("pointermove", apply);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    element.addEventListener("contextmenu", menu);
    return () => {
      window.removeEventListener("pointermove", apply);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
      element.removeEventListener("contextmenu", menu);
      if (controls) controls.enabled = wasEnabled;
      rotateReadout.end();
      useLivePoseStore.getState().clear(session.id);
      canvas.style.cursor = cursor;
    };
  }, [session, gl, camera, get]);

  // Leaving the editor ends any session.
  const editing = useSceneStore((state) => state.editing);
  useEffect(() => {
    if (!editing && useModalTransformStore.getState().session) useModalTransformStore.getState().end();
  }, [editing]);

  const axis = useModalTransformStore((state) => state.axis);
  if (!session) return null;
  return (
    <>
      {session.mode === "rotate" && rotateReadout.readout}
      {session.mode === "move" && axis && <AxisGuide axis={axis} x={session.origin.x} z={session.origin.z} />}
    </>
  );
}

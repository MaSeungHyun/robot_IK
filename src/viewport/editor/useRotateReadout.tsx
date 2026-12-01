import { Html } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import { CircleGeometry, DoubleSide, Vector3 } from "three";
import type { Group, Mesh, Object3D } from "three";
import { ROTATE_READOUT } from "@/constants/viewport";
import { useOverlayHelper } from "@/viewport/useOverlayHelper";

const AXIS = new Vector3();
const TAU = Math.PI * 2;
/** Heading (rad, +CCW seen from above) of an object's local +X axis. Unlike Euler y it never flips past 90 deg. */
const yawOf = (object: Object3D) => {
  AXIS.set(1, 0, 0).applyQuaternion(object.quaternion);
  return Math.atan2(-AXIS.z, AXIS.x);
};

/**
 * Unreal-style rotate readout: a ground wedge from the heading at drag start to the current one
 * plus the signed angle difference. Imperative (no React state per pointer move); the angle is
 * accumulated frame to frame so turns beyond 180 deg keep counting.
 */
export function useRotateReadout() {
  const root = useRef<Group>(null);
  useOverlayHelper(root);
  const wedge = useRef<Mesh>(null);
  const tag = useRef<Group>(null);
  const label = useRef<HTMLSpanElement>(null);
  const run = useRef({ active: false, start: 0, last: 0, total: 0 });

  useEffect(() => () => wedge.current?.geometry.dispose(), []);

  const draw = (object: Object3D) => {
    const state = run.current;
    if (!root.current || !wedge.current || !tag.current) return;
    root.current.position.set(object.position.x, object.position.y + ROTATE_READOUT.lift, object.position.z);
    const sweep = Math.min(Math.abs(state.total), TAU);
    const from = state.total >= 0 ? state.start : state.start + state.total;
    wedge.current.geometry.dispose();
    wedge.current.geometry = new CircleGeometry(ROTATE_READOUT.radius, ROTATE_READOUT.segments, from, Math.max(sweep, 1e-4));
    const mid = state.start + state.total / 2, r = ROTATE_READOUT.radius * 1.2;
    tag.current.position.set(Math.cos(mid) * r, 0, -Math.sin(mid) * r);
    const degrees = (state.total * 180) / Math.PI;
    const shown = Math.abs(degrees) < 0.05 ? 0 : degrees;
    if (label.current) {
      label.current.textContent = `${shown > 0 ? "+" : ""}${shown.toFixed(1)}°`;
      label.current.style.display = "block";
    }
  };
  const begin = (object: Object3D) => {
    const yaw = yawOf(object);
    run.current = { active: true, start: yaw, last: yaw, total: 0 };
    if (root.current) root.current.visible = true;
    draw(object);
  };
  const update = (object: Object3D) => {
    const state = run.current;
    if (!state.active) return;
    const yaw = yawOf(object);
    let step = yaw - state.last;
    if (step > Math.PI) step -= TAU;
    else if (step < -Math.PI) step += TAU;
    state.total += step;
    state.last = yaw;
    draw(object);
  };
  const end = () => {
    run.current.active = false;
    if (root.current) root.current.visible = false;
    if (label.current) label.current.style.display = "none";
  };

  const readout = useMemo(
    () => (
      <group ref={root} visible={false} userData={{ trackingDecoration: true }}>
        {/* CircleGeometry lies in XY; laid flat, local angle t maps to world (cos t, 0, -sin t) = yaw t. */}
        <mesh ref={wedge} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5} raycast={() => null}>
          <circleGeometry args={[ROTATE_READOUT.radius, ROTATE_READOUT.segments, 0, 1e-4]} />
          <meshBasicMaterial color={ROTATE_READOUT.color} transparent opacity={0.3} side={DoubleSide} depthWrite={false} toneMapped={false} fog={false} />
        </mesh>
        <group ref={tag}>
          <Html center style={{ pointerEvents: "none" }}>
            <span
              ref={label}
              style={{ display: "none" }}
              className="whitespace-nowrap rounded-md border border-brand-primary/60 bg-bg-primary/90 px-2 py-0.5 font-mono text-xs tabular-nums text-cyan-200 shadow-lg"
            >
              0.0°
            </span>
          </Html>
        </group>
      </group>
    ),
    [],
  );
  return { readout, begin, update, end };
}

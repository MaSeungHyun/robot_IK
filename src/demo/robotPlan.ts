import { Vector3, type Object3D } from "three";
import { createAnalyticIK } from "@/domain/robot/ik/analyticIK";
import { createJointControl, setJointAngle, type JointControl } from "@/domain/robot/ik/joints";
import { findGripPoint } from "@/domain/robot/ik/robotIK";
import {
  BOLT_STEP, CAR_LINE, CYCLE, DOOR_STEPS, ROBOTS, ROBOT_ELEVATION, boltPoint, boltTimes, doorMountPoint, doorPickPoint, robotYaw, stationZ,
  type Key, type RobotSpec, type Vec3,
} from "@/demo/choreography";

/** IK 순서: [hand00 베이스 요, hand01 어깨, hand02 팔꿈치, hand04 손목, hand03 롤] (domain/robot/ik/analyticIK.ts). */
const JOINTS = ["hand00", "hand01", "hand02", "hand04", "hand03"] as const;

export type RobotRig = { controls: JointControl[]; grip: Object3D };
export function createRig(model: Object3D): RobotRig {
  const controls = JOINTS.map((name) => {
    const node = model.getObjectByName(name);
    if (!node) throw new Error(`데모 로봇 관절이 없습니다: ${name}`);
    return createJointControl(node);
  });
  const grip = findGripPoint(model);
  if (!grip) throw new Error("데모 로봇에 RobotArm_point 가 없습니다");
  return { controls, grip };
}
export function applyAngles(rig: RobotRig, angles: readonly number[]) {
  rig.controls.forEach((control, i) => setJointAngle(control, angles[i]));
}

export type RobotPlan = { spec: RobotSpec; keys: Key[]; problems: string[] };

/** 월드 점 -> 로봇 로컬 (로봇은 spec.x, spec.z 에서 robotYaw 만큼 돌아 서 있다). */
function toLocal(spec: RobotSpec, p: Vec3) {
  const a = robotYaw(spec), dx = p[0] - spec.x, dz = p[2] - spec.z;
  return new Vector3(dx * Math.cos(a) - dz * Math.sin(a), p[1] - ROBOT_ELEVATION, dx * Math.sin(a) + dz * Math.cos(a));
}
const above = (p: Vec3, dy: number): Vec3 => [p[0], p[1] + dy, p[2]];
const DOWN = -Math.PI / 2, FORWARD = 0;
const SWING_HEIGHT = 2.05, SWING_RADIUS = [1.7, 2.1] as const;

/** 베이스 기준 극좌표 (r, 방위각, y) 의 두 점 사이 중간점: 방위각은 짧은 쪽으로 평균해서 팔을 편 채 돌려 올리는 경유점을 만든다. */
function swingVia(spec: RobotSpec, from: Vec3, to: Vec3): Vec3 {
  const polar = (p: Vec3) => ({ r: Math.hypot(p[0] - spec.x, p[2] - spec.z), a: Math.atan2(p[2] - spec.z, p[0] - spec.x) });
  const a = polar(from), b = polar(to);
  let delta = b.a - a.a;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  const r = Math.min(SWING_RADIUS[1], Math.max(SWING_RADIUS[0], (a.r + b.r) / 2)), angle = a.a + delta / 2;
  return [spec.x + Math.cos(angle) * r, SWING_HEIGHT, spec.z + Math.sin(angle) * r];
}

/**
 * 모든 데모 로봇의 관절 키프레임을 만든다. 직교 목표(팁 위치 + 툴 방향)를 해석적 IK 로 풀어 관절각 키프레임으로 바꾸고,
 * 재생 때는 관절 공간에서 보간한다 (팁은 FK 로 그대로 따라간다). `template` 은 장면에 붙이지 않은 로봇 모델 (원점·무회전).
 * 도어 로봇은 도어를 집은 뒤 팔을 높이 든 채 베이스를 돌려(경유점) 차 옆에서 내려 붙인다. 볼트 로봇은 볼트 쪽으로 사선 수평 접근한다.
 */
export function planRobots(template: Object3D): RobotPlan[] {
  const rig = createRig(template);
  const ik = createAnalyticIK(rig.controls, rig.grip);
  return ROBOTS.map((spec) => {
    const problems: string[] = [];
    let current = rig.controls.map((control) => control.angle);
    const keys: Key[] = [];
    const solve = (label: string, point: Vec3, pitch: number) => {
      const solutions = ik.solve(toLocal(spec, point), current, { pitch });
      if (!solutions.length) { problems.push(`${spec.id}: ${label} 도달 불가 (${point.map((v) => v.toFixed(2)).join(", ")})`); return current; }
      current = solutions[0].angles;
      return current;
    };
    // 대기: 차 쪽으로 팔을 접어 든 자세
    const station = spec.role === "door" ? stationZ(1) : stationZ(2);
    const dx = CAR_LINE.x - spec.x, dz = station - spec.z, len = Math.hypot(dx, dz);
    const ready: Vec3 = [spec.x + (dx / len) * 1.6, 1.9, spec.z + (dz / len) * 1.6];
    const key = (t: number, label: string, point: Vec3, pitch: number) => { keys.push({ t, v: [...solve(label, point, pitch)] }); };
    key(0, "대기", ready, DOWN);
    if (spec.role === "door") {
      const s = spec.start, D = DOOR_STEPS;
      const pick = doorPickPoint(spec), mount = doorMountPoint(spec);
      const abovePick = above(pick, 0.4), aboveMount = above(mount, 0.45), via = swingVia(spec, abovePick, aboveMount);
      key(s, "대기", ready, DOWN);
      key(s + D.abovePick, "집기 위", abovePick, DOWN);
      key(s + D.pick, "집기", pick, DOWN);
      key(s + D.attach, "집기 유지", pick, DOWN);
      key(s + D.lift, "들어올림", abovePick, DOWN);
      key(s + D.swing, "돌려 올림", via, DOWN);
      key(s + D.aboveMount, "장착 위", aboveMount, DOWN);
      key(s + D.mount, "장착", mount, DOWN);
      key(s + D.release, "장착 유지", mount, DOWN);
      key(s + D.retreat, "후퇴", above(mount, 0.6), DOWN);
      key(s + D.home, "복귀", ready, DOWN);
    } else {
      key(spec.start, "대기", ready, DOWN);
      // 볼트 쪽으로 사선 접근: 베이스에서 볼트로 향하는 방향의 0.4 m 앞에서 수평으로 밀어 붙인다.
      const backOf = (p: Vec3): Vec3 => { const ox = p[0] - spec.x, oz = p[2] - spec.z, n = Math.hypot(ox, oz); return [p[0] - (ox / n) * 0.4, p[1], p[2] - (oz / n) * 0.4]; };
      for (let b = 0; b < 4; b++) {
        const t = boltTimes(spec, b), p = boltPoint(spec, b);
        key(t.approach, `볼트${b} 접근`, backOf(p), FORWARD);
        key(t.contact, `볼트${b} 접촉`, p, FORWARD);
        key(t.tightenTo, `볼트${b} 조임`, p, FORWARD);
      }
      key(spec.start + 4 * BOLT_STEP, "후퇴", backOf(boltPoint(spec, 3)), FORWARD);
      key(spec.start + 4 * BOLT_STEP + 3, "복귀", ready, DOWN);
    }
    keys.push({ t: CYCLE, v: [...keys[keys.length - 1].v] });
    return { spec, keys, problems };
  });
}

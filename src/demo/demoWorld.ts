import {
  Box3, BoxGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, SphereGeometry, Vector3,
} from "three";
import { AMR_DECK } from "@/constants/cycle";
import {
  BELT_Y, BOLTS, BOLT_X, CAR_LINE, CONVEYORS, DECK_LENGTH, DOCK_AMR1, DOORS, DOOR_PALLET_Z, DOOR_STEPS, EMPTY_STAND, PALLET, ROBOTS,
  amr1Pose, amr2Pose, boltTimes, carZ, cranePlan, craneAxesAt, doorTimes, occupancyAt, palletIn, palletOutConsumer, palletOutProducer,
  ROBOT_ELEVATION, robotYaw, sampleKeys, seg, slotCount, slotPose, smooth, stationZ, type CraneAxes, type DoorKey, type PalletPose,
} from "@/demo/choreography";
import { applyAngles, createRig, planRobots, type RobotPlan, type RobotRig } from "@/demo/robotPlan";

export type DemoModels = { amr: Object3D; pallet: Object3D; robot: Object3D; carFrame: Object3D; doors: Record<DoorKey, Object3D> };
export type DemoWorld = {
  root: Group;
  /** 크레인 3축 현재값 (StackerCrane 의 view 가 읽는다). */
  crane: { axes: CraneAxes };
  /** t = 사이클 안의 시각(0..CYCLE), cycle = 몇 번째 사이클. */
  update: (t: number, cycle: number) => void;
  problems: string[];
  dispose: () => void;
};

const mat = (color: string, metalness = 0.3, roughness = 0.6) => new MeshStandardMaterial({ color, metalness, roughness });
const MATERIALS = {
  frame: mat("#5b6573", 0.6, 0.5), roller: mat("#c9ced6", 0.7, 0.35), yellow: mat("#f0b323", 0.3, 0.5), rail: mat("#3a414b", 0.6, 0.5),
  skid: mat("#4a515c", 0.5, 0.5), load: mat("#3b73d9", 0.4, 0.5), wood: mat("#b58a55", 0.1, 0.85), boltGrey: mat("#9aa1ab", 0.8, 0.3),
  boltGreen: mat("#27c46b", 0.4, 0.4), flash: new MeshStandardMaterial({ color: "#ffb347", emissive: "#ff8c1a", emissiveIntensity: 4, toneMapped: false }),
  st1: mat("#2f6fd0", 0, 0.9), st2: mat("#e8861a", 0, 0.9), dock: mat("#8a93a0", 0.2, 0.8), deck: mat("#3a4350", 0.5, 0.5),
};

function box(parent: Object3D, material: MeshStandardMaterial, size: [number, number, number], pos: [number, number, number]) {
  const mesh = new Mesh(new BoxGeometry(...size), material);
  mesh.position.set(...pos);
  parent.add(mesh);
  return mesh;
}

/** 롤러 컨베이어 (흐름 Z, 롤러 윗면 = BELT_Y). 원점 = 바닥 중심. */
function rollerConveyor(length: number, width = 1.5) {
  const root = new Group();
  const rollers = new CylinderGeometry(0.05, 0.05, width - 0.1, 10);
  for (let z = -length / 2 + 0.1; z < length / 2; z += 0.2) {
    const mesh = new Mesh(rollers, MATERIALS.roller);
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set(0, BELT_Y - 0.05, z);
    root.add(mesh);
  }
  for (const side of [-1, 1]) {
    box(root, MATERIALS.frame, [0.08, 0.16, length], [side * (width / 2), BELT_Y - 0.12, 0]);
    for (const z of [-length / 2 + 0.3, 0, length / 2 - 0.3]) box(root, MATERIALS.frame, [0.08, BELT_Y - 0.2, 0.08], [side * (width / 2), (BELT_Y - 0.2) / 2, z]);
  }
  return root;
}

/** AMR.glb (AMR 컴포넌트처럼 바닥 중심으로 정렬) + 팔레트 2개를 길이 방향으로 싣는 긴 롤러 데크. */
function makeAmr(source: Object3D) {
  const body = source.clone(true);
  const bounds = new Box3().setFromObject(body), center = bounds.getCenter(new Vector3());
  body.position.sub(new Vector3(center.x, bounds.min.y, center.z));
  const root = new Group();
  root.add(body);
  const width = PALLET.halfWidth * 2 + 0.1, rollers = new CylinderGeometry(0.03, 0.03, width - 0.1, 10);
  box(root, MATERIALS.deck, [width * 0.86, BELT_Y - AMR_DECK, DECK_LENGTH * 0.9], [0, (AMR_DECK + BELT_Y) / 2, 0]);
  for (const side of [-1, 1]) box(root, MATERIALS.frame, [0.05, 0.08, DECK_LENGTH], [side * (width / 2 - 0.025), BELT_Y - 0.04, 0]);
  for (let z = -DECK_LENGTH / 2 + 0.06; z < DECK_LENGTH / 2; z += 0.12) {
    const roller = new Mesh(rollers, MATERIALS.roller);
    roller.rotation.z = Math.PI / 2;
    roller.position.set(0, BELT_Y - 0.03, z);
    root.add(roller);
  }
  return root;
}

const lerpAngle = (a: number, b: number, k: number) => a + (b - a) * k;
const DOOR_KEYS: readonly DoorKey[] = ["RL", "FL", "RR", "FR"];
const doorOf = (spec: (typeof ROBOTS)[number]) => spec.door as DoorKey;

export function createDemoWorld(models: DemoModels): DemoWorld {
  const root = new Group();
  root.name = "CarDoorDemo";
  const crane = { axes: { travel: 0, lift: 0, fork: 0 } as CraneAxes };
  const disposables: { dispose: () => void }[] = [];

  // ---- 정적 장면: 컨베이어, 비움 자리, 도크, 차량 라인
  for (const belt of [CONVEYORS.in, CONVEYORS.out]) {
    const conveyor = rollerConveyor(belt.end - belt.start);
    conveyor.position.set(belt.x, 0, (belt.start + belt.end) / 2);
    root.add(conveyor);
  }
  const stand = rollerConveyor(EMPTY_STAND.length, 1.4);
  stand.position.set(EMPTY_STAND.x, 0, (EMPTY_STAND.z[0] + EMPTY_STAND.z[1]) / 2);
  root.add(stand);
  box(root, MATERIALS.dock, [2.4, 0.04, 3.4], [DOCK_AMR1[0], 0.02, DOCK_AMR1[1]]);
  for (const side of [-1, 1]) box(root, MATERIALS.rail, [0.14, 0.1, CAR_LINE.to - CAR_LINE.from], [CAR_LINE.x + side * 0.62, 0.05, (CAR_LINE.to + CAR_LINE.from) / 2]);
  box(root, MATERIALS.st1, [5.2, 0.02, 5.2], [CAR_LINE.x, 0.011, stationZ(1)]);
  box(root, MATERIALS.st2, [5.2, 0.02, 5.2], [CAR_LINE.x, 0.011, stationZ(2)]);

  // ---- 랙 안의 팔레트 (슬롯 점유를 인스턴스로)
  const slotBoxes = new InstancedMesh(new BoxGeometry(PALLET.halfWidth * 2, 0.1, PALLET.halfDepth * 2), MATERIALS.wood, slotCount);
  const slotLoads = new InstancedMesh(new BoxGeometry(1.0, 0.72, 1.0), MATERIALS.load, slotCount);
  root.add(slotBoxes, slotLoads);
  const hiddenMatrix = new Matrix4().makeScale(0, 0, 0), matrix = new Matrix4();
  let shownKey = "";
  function refreshSlots(cycle: number, out: readonly [boolean, boolean], slotsOut: readonly number[]) {
    const key = `${cycle}|${out[0]}|${out[1]}`;
    if (key === shownKey) return;
    shownKey = key;
    const occupied = occupancyAt(cycle).occupied;
    for (let id = 0; id < slotCount; id++) {
      const gone = (out[0] && id === slotsOut[0]) || (out[1] && id === slotsOut[1]);
      if (!occupied.has(id) || gone) { slotBoxes.setMatrixAt(id, hiddenMatrix); slotLoads.setMatrixAt(id, hiddenMatrix); continue; }
      const p = slotPose(id);
      slotBoxes.setMatrixAt(id, matrix.makeTranslation(p.x, p.y + 0.05, p.z));
      slotLoads.setMatrixAt(id, matrix.makeTranslation(p.x, p.y + 0.1 + 0.36, p.z));
    }
    slotBoxes.instanceMatrix.needsUpdate = true;
    slotLoads.instanceMatrix.needsUpdate = true;
  }

  // ---- 팔레트(+도어): 입고 2개, 반출 2개, 소비 2개. 팔레트 0 = A(왼쪽 도어 2짝), 1 = B(오른쪽 도어 2짝)
  const PALLET_DOORS: readonly (readonly [DoorKey, DoorKey])[] = [["RL", "FL"], ["RR", "FR"]];
  const makePallet = (index: number, withDoors: boolean) => {
    const group = new Group();
    group.add(models.pallet.clone(true));
    if (withDoors) PALLET_DOORS[index].forEach((key, slot) => {
      const door = models.doors[key].clone(true);
      door.position.set(0, PALLET.height + DOORS[key].height, DOOR_PALLET_Z[slot]);
      door.rotation.y = Math.PI / 2;
      group.add(door);
    });
    root.add(group);
    return group;
  };
  const palIn = [makePallet(0, true), makePallet(1, true)], palProd = [makePallet(0, true), makePallet(1, true)], palCons = [makePallet(0, false), makePallet(1, false)];
  /** 소비 팔레트의 도어는 팔레트 위 → 로봇 팁 → 차체 로 옮겨 다니므로 월드 좌표로 직접 움직인다. */
  const consDoors = Object.fromEntries(DOOR_KEYS.map((key) => { const d = models.doors[key].clone(true); root.add(d); return [key, d]; })) as Record<DoorKey, Object3D>;
  const place = (target: Object3D, pose: PalletPose) => {
    target.visible = pose.visible;
    if (pose.visible) { target.position.set(pose.x, pose.y, pose.z); target.rotation.y = pose.yaw; target.scale.setScalar(pose.scale ?? 1); }
  };

  // ---- AMR
  const amr1 = makeAmr(models.amr), amr2 = makeAmr(models.amr);
  root.add(amr1, amr2);

  // ---- 차량 (슬롯 -1..3): 바닥 프레임 + 도어 4짝 + 힌지 볼트 8개
  type Body = { slot: number; group: Group; doors: Record<DoorKey, Object3D>; bolts: { mesh: Mesh; side: -1 | 1; index: number; door: DoorKey }[] };
  const bodies: Body[] = [-1, 0, 1, 2, 3].map((slot) => {
    const group = new Group();
    box(group, MATERIALS.skid, [1.9, 0.14, 4.6], [0, 0.17, 0]);
    const frame = models.carFrame.clone(true);
    frame.position.y = CAR_LINE.elevation;
    group.add(frame);
    const doors = Object.fromEntries(DOOR_KEYS.map((key) => {
      const door = models.doors[key].clone(true);
      door.position.set(DOORS[key].top[0], CAR_LINE.elevation + DOORS[key].top[1], DOORS[key].top[2]);
      group.add(door);
      return [key, door];
    })) as Record<DoorKey, Object3D>;
    const bolts = ([-1, 1] as const).flatMap((side) => BOLTS.map((p, index) => {
      const mesh = new Mesh(new CylinderGeometry(0.035, 0.035, 0.05, 10), MATERIALS.boltGrey);
      mesh.rotation.z = Math.PI / 2;
      mesh.position.set(side * BOLT_X, CAR_LINE.elevation + p[1], p[2]);
      group.add(mesh);
      const front = index < 2;
      return { mesh, side, index, door: `${front ? "F" : "R"}${side < 0 ? "L" : "R"}` as DoorKey };
    }));
    root.add(group);
    return { slot, group, doors, bolts };
  });

  // ---- 로봇 (같은 GLB 를 6번 복제, IK 키프레임은 장면 밖 템플릿으로 계산)
  const plans: RobotPlan[] = planRobots(models.robot.clone(true));
  const problems = plans.flatMap((plan) => plan.problems);
  const robots = plans.map((plan) => {
    const group = new Group();
    group.position.set(plan.spec.x, ROBOT_ELEVATION, plan.spec.z);
    group.rotation.y = robotYaw(plan.spec);
    // 받침대
    const pedestal = new Mesh(new CylinderGeometry(0.5, 0.6, ROBOT_ELEVATION, 20), MATERIALS.frame);
    pedestal.position.set(plan.spec.x, ROBOT_ELEVATION / 2, plan.spec.z);
    root.add(pedestal);
    const model = models.robot.clone(true);
    group.add(model);
    root.add(group);
    const rig: RobotRig = createRig(model);
    return { plan, group, rig };
  });
  const flash = new Mesh(new SphereGeometry(0.07, 12, 8), MATERIALS.flash);
  const flashes = [flash, flash.clone()];
  flashes.forEach((f) => { f.visible = false; root.add(f); });
  disposables.push(...Object.values(MATERIALS), slotBoxes, slotLoads);

  const tip = new Vector3();
  const doorRelease = Object.fromEntries(ROBOTS.filter((r) => r.role === "door").map((r) => [doorOf(r), doorTimes(r).release])) as Record<DoorKey, number>;
  function update(t: number, cycle: number) {
    const plan = cranePlan(cycle);
    crane.axes = craneAxesAt(plan, t);
    refreshSlots(cycle, [t >= plan.pickOut[0], t >= plan.pickOut[1]], plan.slotsOut);

    // 팔레트
    ([0, 1] as const).forEach((i) => {
      place(palIn[i], palletIn(i, t, plan));
      place(palProd[i], palletOutProducer(i, t, plan));
      place(palCons[i], palletOutConsumer(i, t));
    });
    // AMR
    const a1 = amr1Pose(t), a2 = amr2Pose(t);
    amr1.position.set(a1[0], 0, a1[1]);
    amr1.rotation.y = a1[2];
    amr2.position.set(a2[0], 0, a2[1]);
    amr2.rotation.y = a2[2];

    // 로봇
    flashes.forEach((f) => { f.visible = false; });
    robots.forEach(({ plan: robotPlan, group, rig }) => {
      const { spec } = robotPlan;
      applyAngles(rig, sampleKeys(robotPlan.keys, t));
      group.updateMatrixWorld(true);
      rig.grip.getWorldPosition(tip);
      if (spec.role === "door") {
        const key = doorOf(spec), door = consDoors[key], times = doorTimes(spec), pallet = palCons[spec.pallet ?? 0];
        door.visible = t < times.release;
        if (!door.visible) return;
        if (t < times.attach) {
          // 팔레트 위 (팔레트 로컬 → 월드)
          const dz = DOOR_PALLET_Z[spec.slotOnPallet ?? 0], yaw = pallet.rotation.y;
          door.visible = pallet.visible;
          door.position.set(pallet.position.x + dz * Math.sin(yaw), pallet.position.y + PALLET.height + DOORS[key].height, pallet.position.z + dz * Math.cos(yaw));
          door.rotation.y = yaw + Math.PI / 2;
        } else {
          // 로봇이 흡착한 채 돌려 올려 차 옆에서 내려 붙인다: 도어 방향은 들어올린 뒤 돌려 올리는 동안 장착 방향(0)으로 돈다.
          door.position.copy(tip);
          door.rotation.y = lerpAngle(Math.PI, 0, smooth(seg(t, times.liftEnd, spec.start + DOOR_STEPS.aboveMount)));
        }
      } else {
        // 볼트 로봇: 조이는 동안 팁에 불꽃(토크 표시)
        const side = spec.side < 0 ? 0 : 1;
        for (let b = 0; b < BOLTS.length; b++) {
          const w = boltTimes(spec, b);
          if (t >= w.tightenFrom && t < w.tightenTo) {
            const f = flashes[side];
            f.visible = true;
            f.position.copy(tip);
            f.scale.setScalar(0.7 + 0.5 * Math.abs(Math.sin((t - w.tightenFrom) * 18)));
          }
        }
      }
    });

    // 차량: 스톱앤고 이동, 도어·볼트 상태
    for (const body of bodies) {
      const z = carZ(body.slot, t);
      body.group.position.set(CAR_LINE.x, 0, z);
      body.group.visible = z <= CAR_LINE.to && z >= CAR_LINE.from;
      for (const key of DOOR_KEYS) body.doors[key].visible = body.slot >= 2 || (body.slot === 1 && t >= doorRelease[key]);
      for (const bolt of body.bolts) {
        bolt.mesh.visible = body.doors[bolt.door].visible;
        const spec = ROBOTS[bolt.side < 0 ? 4 : 5];
        const tightened = body.slot >= 3 || (body.slot === 2 && t >= boltTimes(spec, bolt.index).tightenTo);
        bolt.mesh.material = tightened ? MATERIALS.boltGreen : MATERIALS.boltGrey;
      }
    }
  }

  return { root, crane, update, problems, dispose: () => disposables.forEach((d) => d.dispose()) };
}

// 연출 데모(src/demo) 검증: 로봇 IK 도달 가능성, 크레인 시간표가 사이클 안에 끝나는지, 슬롯 점유 일관성.
//   node scripts/verify-demo.mjs
import fs from "node:fs";
import { createServer } from "vite";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const server = await createServer({ root: process.cwd(), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
const load = (f) => new Promise((res, rej) => { const b = fs.readFileSync(f); new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), "", (g) => res(g.scene), rej); });
let failed = 0;
const check = (ok, message) => { console.log(`${ok ? "OK  " : "FAIL"} ${message}`); if (!ok) failed++; };
try {
  const c = await server.ssrLoadModule("/src/demo/choreography.ts");
  const r = await server.ssrLoadModule("/src/demo/robotPlan.ts");

  // 1. 로봇 도달 가능성
  const plans = r.planRobots(await load("src/demo/models/RobotArm.glb"));
  for (const plan of plans) {
    check(plan.problems.length === 0, `${plan.spec.id}: IK 키프레임 ${plan.keys.length}개${plan.problems.length ? " / " + plan.problems.join("; ") : ""}`);
    check(plan.keys.every((k, i) => i === 0 || k.t >= plan.keys[i - 1].t), `${plan.spec.id}: 키 시각이 단조 증가`);
  }

  // 2. 크레인: 여러 사이클에서 사이클 안에 끝나고, 팔레트 2개가 컨베이어 끝까지 가는지
  const outTravel = c.CONVEYORS.out.end - c.PALLET.halfDepth - c.CONVEYORS.out.start - c.PALLET.halfDepth + c.PALLET.halfDepth;
  let worstEnd = 0, worstOut = 0, bad = 0;
  for (let n = 0; n < 300; n++) {
    const plan = c.cranePlan(n);
    worstEnd = Math.max(worstEnd, plan.end);
    worstOut = Math.max(worstOut, plan.placeOut[1] + (outTravel - 1.4) / c.CONVEYORS.out.speed);
    const slots = [...plan.slotsIn, ...plan.slotsOut];
    if (new Set(slots).size !== 4) bad++;
    for (let i = 0; i < 2; i++) {
      if (plan.pickIn[i] < c.inboundReadyAt[i] || plan.placeIn[i] <= plan.pickIn[i] || plan.pickOut[i] <= plan.placeIn[i] || plan.placeOut[i] <= plan.pickOut[i]) bad++;
    }
    if (plan.pickIn[1] <= plan.placeOut[0]) bad++;
    const occ = c.occupancyAt(n).occupied;
    if (plan.slotsIn.some((id) => occ.has(id)) || plan.slotsOut.some((id) => !occ.has(id))) bad++;
  }
  check(worstEnd < c.CYCLE - 2, `크레인 최장 종료 ${worstEnd.toFixed(1)}s < 사이클 ${c.CYCLE}s`);
  check(worstOut < c.CYCLE - 1, `출고 팔레트 2개가 컨베이어 끝에 도착하는 최장 시각 ${worstOut.toFixed(1)}s < ${c.CYCLE}s`);
  check(bad === 0, `슬롯·순서 일관성 (오류 ${bad})`);
  const all = []; for (let n = 0; n < 300; n++) all.push(...c.cranePlan(n).keys);
  const lifts = all.map((k) => k.v[1]), travels = all.map((k) => k.v[0]);
  check(Math.min(...lifts) >= 0 && Math.max(...lifts) <= 8.85 + 1e-6, `크레인 승강 범위 ${Math.min(...lifts).toFixed(2)}~${Math.max(...lifts).toFixed(2)} m (0~8.85)`);
  check(Math.min(...travels) >= 0 && Math.max(...travels) <= 16 + 1e-6, `크레인 주행 범위 ${Math.min(...travels).toFixed(2)}~${Math.max(...travels).toFixed(2)} m (0~16)`);

  // 3. AMR · 로봇 일정
  const mono = (keys) => keys.every((k, i) => i === 0 || k.t >= keys[i - 1].t);
  check(mono(c.AMR1_KEYS) && mono(c.AMR2_KEYS), "AMR 키 단조 증가");
  const T = c.AMR2_TIMES, back = c.AMR2_KEYS[c.AMR2_KEYS.length - 2].t;
  check(back <= c.CYCLE - 1, `AMR2 가 출고 컨베이어 끝으로 돌아오는 시각 ${back.toFixed(1)}s <= 사이클`);
  check(c.AMR2_LOAD[1].to < T.westArrive, `AMR2 팔레트 2개 적재(${c.AMR2_LOAD[1].to}s) 후 출발 (서쪽 도착 ${T.westArrive.toFixed(1)}s)`);
  const doorRobots = c.ROBOTS.filter((r) => r.role === "door"), boltRobots = c.ROBOTS.filter((r) => r.role === "bolt");
  check(doorRobots.every((r) => r.start + c.DOOR_STEPS.home < c.CAR_LINE.advanceFrom), `도어 로봇 복귀 ${Math.max(...doorRobots.map((r) => r.start + c.DOOR_STEPS.home)).toFixed(1)}s < 차 이동 ${c.CAR_LINE.advanceFrom}s`);
  check(boltRobots.every((r) => r.start + 4 * c.BOLT_STEP + 3 < c.CAR_LINE.advanceFrom), "볼트 로봇이 차 이동 전에 끝난다");
  check(T.westLeave >= doorRobots[0].start + c.DOOR_STEPS.lift && T.eastLeave >= doorRobots[2].start + c.DOOR_STEPS.lift, "AMR2 는 도어가 들어올려진 뒤에 정차 위치를 떠난다");
} finally { await server.close(); }
console.log(failed ? `\n${failed}건 실패` : "\n모두 통과");
process.exit(failed ? 1 : 0);

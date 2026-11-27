import type { Object3D } from "three";
import { CRANE_NODES, normKey } from "@/domain/crane/rigNames";
import { craneLiftRange, craneTravelRange, type CraneAxes, type CraneRig, type RigSource, type Vec3 } from "@/domain/crane/craneRig";
import { RIG_AXIS_SKEW, RIG_REACH_TOLERANCE, RIG_UNIT_LIMITS, RigReport, collectRigNodes, pickRigNode, type RigNode } from "@/lib/three/glbRig";

/** 움직이는 노드: 객체와 저장 자세의 부모 프레임 위치 (애니메이션은 rest + 변위). */
export type CraneBinding = { object: Object3D; rest: Vec3 };
export type CraneBind = { travel: CraneBinding | null; carriage: CraneBinding | null; fork: CraneBinding | null; forkMid: CraneBinding[] };
export type CraneExtract = { rig: CraneRig; bind: CraneBind; report: RigReport; /** 규약 노드가 하나도 없음 → 이 모델은 쓰지 말고 플레이스홀더로 */ empty: boolean };

const binding = (node: RigNode | undefined): CraneBinding | null => (node ? { object: node.object, rest: { ...node.local } } : null);

/**
 * 크레인 모델(GLB 또는 같은 이름의 노드를 가진 플레이스홀더)에서 rig 와 구동 바인딩을 읽는다.
 * 없는 노드는 `fallback` (플레이스홀더 계산값)으로 대체하고 report 에 경고를 남긴다. 저장 자세에서 한 번 호출한다.
 */
export function extractCraneRig(root: Object3D, fallback: CraneRig, placeholder: boolean): CraneExtract {
  const report = new RigReport();
  const nodes = collectRigNodes(root);
  const origin: RigSource = placeholder ? "placeholder" : "glb";
  const sources: Record<string, RigSource> = {};

  const point = (id: string, name: string, required: boolean, fb: Vec3 | null): Vec3 | null => {
    if (required) report.total++;
    const node = pickRigNode(nodes, name, report);
    if (!node) {
      sources[id] = "default";
      report.add(required ? "NODE_MISSING_REQUIRED" : "NODE_MISSING_OPTIONAL", required ? "warn" : "info", required ? "필수 노드가 없어 기본값을 씁니다" : "선택 노드가 없습니다", name);
      return fb;
    }
    if (required) report.found++;
    if (!node.plain) report.add("NOT_PLAIN", "warn", "회전/스케일이 있어 위치만 읽습니다 (이동 방향이 틀어질 수 있음)", name);
    sources[id] = origin;
    return node.root;
  };
  const group = (name: string) => {
    report.total++;
    const node = pickRigNode(nodes, name, report);
    if (!node) {
      report.add("AXIS_NODE_MISSING", "warn", "구동 노드가 없어 이 축은 움직이지 않습니다", name);
      return undefined;
    }
    report.found++;
    if (!node.plain) report.add("NOT_PLAIN", "warn", "구동 그룹에 회전/스케일이 있어 이동 방향이 틀어질 수 있습니다", name);
    return node;
  };

  const travel = group(CRANE_NODES.travel), carriage = group(CRANE_NODES.carriage), fork = group(CRANE_NODES.fork);
  // 선택: 중간단 (Crane_Fork_Mid1, Mid2 ...). 이름 순.
  const midPrefix = normKey(CRANE_NODES.forkMidPrefix);
  const mids = [...nodes.entries()].filter(([key]) => key.startsWith(midPrefix)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, list]) => list[0]);

  const railStart = point("railStart", CRANE_NODES.railStart, true, fallback.railStart)!;
  const railEnd = point("railEnd", CRANE_NODES.railEnd, true, fallback.railEnd)!;
  const mastTop = point("mastTop", CRANE_NODES.mastTop, true, fallback.mastTop)!;
  const forkPoint = point("forkPoint", CRANE_NODES.forkPoint, true, fallback.forkPoint)!;
  const reach = point("forkStroke", CRANE_NODES.forkReach, true, null);
  const reachNeg = point("forkStrokeNeg", CRANE_NODES.forkReachNeg, false, null);
  const pdIn = point("pdIn", CRANE_NODES.pdIn, true, fallback.pdIn);
  const pdOut = point("pdOut", CRANE_NODES.pdOut, true, fallback.pdOut);
  const forkStroke = reach ? Math.abs(reach.x - forkPoint.x) : fallback.forkStroke;
  // 음의 돌출은 선택: 없으면 대칭 가정.
  const forkStrokeNeg = reachNeg ? Math.abs(reachNeg.x - forkPoint.x) : forkStroke;
  sources.forkStrokeNeg = reachNeg ? origin : reach ? origin : "default";
  if (!reach) sources.forkStroke = "default";

  const rig: CraneRig = {
    railStart, railEnd,
    travelRest: travel?.root ?? fallback.travelRest,
    carriageRest: carriage?.root ?? fallback.carriageRest,
    mastTop, forkPoint, forkStroke, forkStrokeNeg, pdIn, pdOut,
    parts: { travel: travel?.name ?? null, carriage: carriage?.name ?? null, fork: fork?.name ?? null, forkMid: mids.map((n) => n.name) },
    sources,
  };
  sources.travelRest = travel ? origin : "default";
  sources.carriageRest = carriage ? origin : "default";

  // ---- 검증 (모델러 규약 위반 안내). 모두 비치명적.
  const known = report.found + [reach, reachNeg].filter(Boolean).length;
  const empty = known === 0 && !travel && !carriage && !fork;
  if (empty) report.add("RIG_EMPTY", "error", "규약 노드(Crane_*)가 하나도 없어 플레이스홀더로 대체합니다");
  if (!placeholder && !empty) {
    const range = craneTravelRange(rig), height = rig.mastTop.y;
    const [hMin, hMax] = RIG_UNIT_LIMITS.mastHeight, [rMin, rMax] = RIG_UNIT_LIMITS.railLength;
    if (height < hMin || height > hMax || range < rMin || range > rMax)
      report.add("UNIT_SUSPECT", "warn", `마스트 높이 ${height.toFixed(2)} m · 레일 길이 ${range.toFixed(2)} m: mm 로 내보냈거나 스케일 오류일 수 있습니다`);
    if (Math.abs(rig.railEnd.x - rig.railStart.x) > RIG_AXIS_SKEW * Math.max(range, 1e-6))
      report.add("AXIS_SUSPECT", "warn", "레일 방향이 Z 축이 아닙니다 (규약: 통로 = +Z)");
    for (const [id, pd] of [["Crane_PD_In_point", rig.pdIn], ["Crane_PD_Out_point", rig.pdOut]] as const) {
      if (!pd) continue;
      const dx = pd.x - rig.forkPoint.x;
      if (Math.abs(dx) > (dx >= 0 ? rig.forkStroke : rig.forkStrokeNeg) + RIG_REACH_TOLERANCE)
        report.add("PD_UNREACHABLE", "warn", "포크 스트로크 밖입니다 (P&D 를 크레인이 집을 수 없음)", id);
      const pivotY = pd.y - (rig.forkPoint.y - rig.carriageRest.y);
      if (pivotY < rig.carriageRest.y - RIG_REACH_TOLERANCE || pivotY > rig.carriageRest.y + craneLiftRange(rig) + RIG_REACH_TOLERANCE)
        report.add("PD_UNREACHABLE", "warn", "승강 범위 밖입니다 (P&D 높이)", id);
    }
  }
  return { rig, bind: { travel: binding(travel), carriage: binding(carriage), fork: binding(fork), forkMid: mids.map((n) => binding(n)!) }, report, empty };
}

/** 축 값을 모델에 적용한다 (저장 자세 + 변위). 노드가 없는 축은 건너뛴다. */
export function applyCraneAxes(bind: CraneBind, rig: CraneRig, axes: CraneAxes) {
  const startZ = Math.min(rig.railStart.z, rig.railEnd.z);
  if (bind.travel) bind.travel.object.position.set(bind.travel.rest.x, bind.travel.rest.y, bind.travel.rest.z + (startZ + axes.travel - rig.travelRest.z));
  if (bind.carriage) bind.carriage.object.position.set(bind.carriage.rest.x, bind.carriage.rest.y + axes.lift, bind.carriage.rest.z);
  if (bind.fork) bind.fork.object.position.set(bind.fork.rest.x + axes.fork, bind.fork.rest.y, bind.fork.rest.z);
  // 텔레스코픽 중간단: 단 순서대로 스트로크를 1/(n+1) 씩 나눠 가진다.
  bind.forkMid.forEach((mid, i, all) => mid.object.position.set(mid.rest.x + (axes.fork * (i + 1)) / (all.length + 1), mid.rest.y, mid.rest.z));
}

/** Crane_Travel 노드가 없을 때 모델 전체를 주행시키기 위한 z 이동량. */
export const craneWrapperTravelZ = (rig: CraneRig, axes: CraneAxes) =>
  Math.min(rig.railStart.z, rig.railEnd.z) + axes.travel - rig.travelRest.z;

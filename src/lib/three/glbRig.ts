import { Matrix4, Vector3, type Mesh, type Object3D } from "three";
import { normKey } from "@/domain/crane/rigNames";
import type { RigSource, Vec3 } from "@/domain/crane/craneRig";
import { log } from "@/stores/useLogStore";

/**
 * GLB 상호작용 지점 읽기 공용 도구 (크레인·AS/RS 랙·크레인 컨베이어). 규약: docs/stacker-crane-design.md 9장.
 * 기존 모델들과 같은 방식이다: 이름 있는 empty (*_point) 의 위치만 읽고(회전·스케일은 읽지 않음), 이름은 대소문자·".001"·"."
 * 에 관대하게 비교하며, 노드가 없으면 throw 하지 않고 기본값 + 경고로 계속한다.
 */

/** 숫자 허용 오차: empty/구동 그룹의 회전·스케일이 항등으로 보이는 한계. */
const PLAIN_EPS = 1e-4;
/** 모델 단위 점검 범위 (m): 마스트 높이가 이 밖이면 mm 로 내보냈거나 스케일 오류를 의심한다. */
export const RIG_UNIT_LIMITS = { mastHeight: [2, 40], railLength: [1, 200] } as const;
/** 레일 방향이 Z 에서 이 비율 넘게 벗어나면 규약 위반(통로 = +Z)으로 본다. */
export const RIG_AXIS_SKEW = 0.05;
/** 위치 비교 허용 오차 (m): 도달 가능 검사. */
export const RIG_REACH_TOLERANCE = 0.02;

export type RigNode = {
  /** 저작된 이름 (GLTFLoader 가 "." 를 지운 경우 userData.name). */
  name: string;
  object: Object3D;
  /** 부모 이름 키 (루트 직계면 null). */
  parentKey: string | null;
  /** 부모 프레임에서의 위치 = object.position (저장 자세). */
  local: Vec3;
  /** 루트 프레임에서의 위치 (저장 자세). */
  root: Vec3;
  /** 회전 항등 · 스케일 1 인가. */
  plain: boolean;
};

const authoredName = (object: Object3D) => (typeof object.userData?.name === "string" ? (object.userData.name as string) : object.name);
const vec = (v: Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z });

/**
 * 루트 아래 모든 노드를 이름 키별로 모은다 (저장 자세: 애니메이션을 적용하기 전에 한 번 호출한다).
 * 같은 키가 둘 이상이면 배열에 모두 담긴다 (NAME_DUPLICATE 점검용).
 */
export function collectRigNodes(root: Object3D): Map<string, RigNode[]> {
  root.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(root.matrixWorld).invert();
  const out = new Map<string, RigNode[]>();
  const world = new Vector3();
  root.traverse((object) => {
    if (object === root || !object.name) return;
    const name = authoredName(object);
    const key = normKey(name);
    const parent = object.parent && object.parent !== root ? normKey(authoredName(object.parent)) : null;
    world.setFromMatrixPosition(object.matrixWorld).applyMatrix4(inverse);
    const q = object.quaternion, s = object.scale;
    const plain = Math.abs(q.x) < PLAIN_EPS && Math.abs(q.y) < PLAIN_EPS && Math.abs(q.z) < PLAIN_EPS && Math.abs(q.w - 1) < PLAIN_EPS
      && Math.abs(s.x - 1) < PLAIN_EPS && Math.abs(s.y - 1) < PLAIN_EPS && Math.abs(s.z - 1) < PLAIN_EPS;
    const node: RigNode = { name, object, parentKey: parent, local: vec(object.position), root: vec(world), plain };
    const list = out.get(key);
    if (list) list.push(node); else out.set(key, [node]);
  });
  return out;
}

export type RigSeverity = "error" | "warn" | "info";
export type RigIssue = { code: string; severity: RigSeverity; message: string; node?: string };

/** 점검 결과 모음: 한 번 만들고 add 로 쌓은 뒤 flushRigReport 로 로그에 낸다. */
export class RigReport {
  readonly issues: RigIssue[] = [];
  /** 규약 노드 사용 현황: 찾음 / 전체 필수 수. */
  found = 0;
  total = 0;
  /** 항목별 출처. */
  readonly sources: Record<string, RigSource> = {};
  add(code: string, severity: RigSeverity, message: string, node?: string) {
    this.issues.push({ code, severity, message, node });
  }
  count(severity: RigSeverity) {
    return this.issues.filter((issue) => issue.severity === severity).length;
  }
}

/** 같은 (모델, 코드, 노드) 는 한 번만 로그에 낸다. */
const reported = new Set<string>();

/** 요약 한 줄 + 오류/경고는 로그 패널(useLogStore), 정보는 콘솔(debug)로. 플레이스홀더는 조용히 넘어간다. */
export function flushRigReport(label: string, report: RigReport, placeholder = false) {
  if (placeholder) return;
  const fresh = report.issues.filter((issue) => {
    const key = `${label}|${issue.code}|${issue.node ?? ""}`;
    if (reported.has(key)) return false;
    reported.add(key);
    return true;
  });
  for (const issue of fresh) {
    const text = `${label}: ${issue.message}${issue.node ? ` (${issue.node})` : ""} [${issue.code}]`;
    if (issue.severity === "info") console.debug(text);
    else log(issue.severity === "error" ? "error" : "warning", text);
  }
  if (fresh.length) {
    const summary = `${label} 규약 검증 — 오류 ${report.count("error")} · 경고 ${report.count("warn")} · 정보 ${report.count("info")} (필수 ${report.found}/${report.total} 사용)`;
    if (report.count("error") || report.count("warn")) log("warning", summary);
    else console.debug(summary);
  }
}

/** 이름으로 노드 하나 고르기. 같은 키가 여러 개면 첫 번째를 쓰고 NAME_DUPLICATE 경고를 남긴다. */
export function pickRigNode(nodes: Map<string, RigNode[]>, name: string, report: RigReport): RigNode | undefined {
  const list = nodes.get(normKey(name));
  if (!list?.length) return undefined;
  if (list.length > 1) report.add("NAME_DUPLICATE", "warn", `같은 이름의 노드가 ${list.length}개 있어 첫 번째를 씁니다`, name);
  return list[0];
}

/** 움직이는 모델의 메쉬를 정적 인스턴싱에서 제외한다 (SceneInstances 는 메쉬 자신의 userData 만 본다). */
export function markDynamic(root: Object3D) {
  root.traverse((node) => { if ((node as Mesh).isMesh) node.userData.excludeFromInstancing = true; });
}

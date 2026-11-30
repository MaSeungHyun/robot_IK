import type { ThreeEvent } from "@react-three/fiber";
import type { Intersection, Object3D } from "three";
import { useCargoStore } from "@/stores/useCargoStore";
import { useSceneStore } from "@/stores/useSceneStore";
import { cargoBoxId, sceneOwner } from "@/viewport/scene/sceneOwner";

export type SelectableTarget = { kind: "equipment"; id: string } | { kind: "box"; id: string };

function ownerOfHit(hit: Intersection): Object3D | null {
  const owners = hit.object.userData.instanceOwners as (Object3D | undefined)[] | undefined;
  if (owners && hit.instanceId != null && hit.instanceId >= 0) return owners[hit.instanceId] ?? null;
  return hit.object;
}

function targetOf(node: Object3D | null): SelectableTarget | null {
  if (!node) return null;
  const box = cargoBoxId(node);
  if (box) return { kind: "box", id: box };
  const id = sceneOwner(node);
  return id ? { kind: "equipment", id } : null;
}

function keyOf(target: SelectableTarget) {
  return `${target.kind}:${target.id}`;
}

/**
 * 눈에 보이는 TransformControls 핸들(축·링)인지 확인한다.
 * TransformControlsPlane은 선택된 객체에 붙는 100000×100000 투명 평면이라,
 * 뒤에 있는 설비를 클릭해도 intersections[0]이 되어 순환을 막으므로 여기서 제외한다.
 */
function isInteractiveGizmoHandle(node: Object3D | null) {
  for (; node; node = node.parent) {
    const type = node.type;
    const name = typeof node.name === "string" ? node.name : "";
    if (type === "TransformControlsPlane" || name === "TransformControlsPlane") return false;
    if (type === "TransformControlsGizmo" || name.startsWith("TransformControlsGizmo")) return true;
  }
  return false;
}

/**
 * 가장 가까운 교차점이 기즈모 핸들이면 선택 순환을 하지 않는다.
 * (핸들은 onClick이 없어 뒤에 있는 설비 핸들러가 먼저 실행될 수 있다.)
 * 드래그는 isSelectionClick의 delta 검사로 이미 걸러진다.
 */
export function isBlockedByTransformGizmo(event: ThreeEvent<MouseEvent>) {
  const first = event.intersections[0];
  if (!first) return false;
  if (targetOf(ownerOfHit(first))) return false;
  return isInteractiveGizmoHandle(first.object);
}

/**
 * 설비와 함께 맞은 바닥(방·벽, kind "floor")은 순환 목록에서 뺀다.
 * 빼지 않으면 맨 뒤 설비 다음이 바닥이 되어, 다시 맨 앞 설비로 돌아가지 않는 것처럼 보인다.
 * 바닥만 맞은 경우에는 그대로 남겨 바닥 선택을 유지한다.
 */
function forCycling(targets: SelectableTarget[]): SelectableTarget[] {
  const kinds = new Map(useSceneStore.getState().objects.map((object) => [object.id, object.kind]));
  const withoutFloor = targets.filter((target) => target.kind === "box" || kinds.get(target.id) !== "floor");
  return withoutFloor.length ? withoutFloor : targets;
}

/**
 * 레이에 맞은 선택 가능 대상(설비·화물 박스)을 앞→뒤 거리 순으로 모은다.
 * 같은 설비/박스의 자식 메시는 가장 가까운 히트만 남긴다.
 */
export function hitSelectableTargets(event: ThreeEvent<MouseEvent>): SelectableTarget[] {
  const hits: SelectableTarget[] = [];
  const seen = new Set<string>();
  const known = new Set(useSceneStore.getState().objects.map((object) => object.id));
  const registry = useCargoStore.getState().registry;
  for (const hit of event.intersections) {
    const target = targetOf(ownerOfHit(hit));
    if (!target) continue;
    if (target.kind === "equipment" && !known.has(target.id)) continue;
    if (target.kind === "box" && registry && !registry.box(target.id)) continue;
    const key = keyOf(target);
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push(target);
  }
  return hits;
}

/** 이미 선택된 대상이 레이 위에 있으면 바로 다음(맨 뒤에선 맨 앞), 아니면 가장 앞. */
export function nextSelectableTarget(event: ThreeEvent<MouseEvent>, fallback: SelectableTarget): SelectableTarget {
  const hits = forCycling(hitSelectableTargets(event));
  if (!hits.length) return fallback;
  const box = useCargoStore.getState().selectedBoxId;
  const selected = useSceneStore.getState().selected;
  const current = box ? keyOf({ kind: "box", id: box }) : selected ? keyOf({ kind: "equipment", id: selected }) : null;
  const index = current ? hits.findIndex((hit) => keyOf(hit) === current) : -1;
  if (index < 0) return hits[0];
  return hits[(index + 1) % hits.length];
}

/** 편집 모드용: 화물 박스를 제외한 설비 id만 순환한다. */
export function nextEquipmentIdAlongRay(event: ThreeEvent<MouseEvent>, fallbackId: string): string {
  const hits = forCycling(hitSelectableTargets(event)).filter((hit) => hit.kind === "equipment").map((hit) => hit.id);
  if (!hits.length) return fallbackId;
  const current = useSceneStore.getState().selected;
  const index = current ? hits.indexOf(current) : -1;
  if (index < 0) return hits[0];
  return hits[(index + 1) % hits.length];
}

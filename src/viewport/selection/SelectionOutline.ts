import {
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Scene,
  SkinnedMesh,
  type ColorRepresentation,
  type Object3D,
  type Vector2,
} from "three";
import type { SceneInstances } from "@/viewport/instancing/SceneInstances";
import { editableGroups } from "@/viewport/editor/editableRegistry";
import { outlineWarmupMaterials } from "@/viewport/selection/SilhouetteOutlinePass";

import {
  OUTLINE_ADD_CLAMP,
  OUTLINE_AA_PX,
  OUTLINE_COLOR,
  OUTLINE_CORE_ADD_CLAMP,
  OUTLINE_CORE_COLOR,
  OUTLINE_CORE_MIX,
  OUTLINE_CORE_WIDTH_PX,
  OUTLINE_SEARCH_PX,
  OUTLINE_SIDE_WIDTH_PX,
} from "@/viewport/selection/outlineStyle";

export {
  OUTLINE_ADD_CLAMP,
  OUTLINE_AA_PX,
  OUTLINE_COLOR,
  OUTLINE_CORE_ADD_CLAMP,
  OUTLINE_CORE_COLOR,
  OUTLINE_CORE_MIX,
  OUTLINE_CORE_WIDTH_PX,
  OUTLINE_SEARCH_PX,
  OUTLINE_SIDE_WIDTH_PX,
};

/** 선택이 바뀐 뒤 비인스턴스 메시(스캐너·도어·AMR 램프 등)를 다시 찾는 첫 간격 (프레임). 비동기 로드로 늦게 붙는 메시를 잡는다. */
const DIRECT_RESCAN_FIRST_FRAMES = 15;

/** 비인스턴스 메시 재탐색 간격의 상한 (프레임). 간격은 탐색마다 두 배로 늘어 이 값에서 멈춘다 (매번 씬 전체를 훑지 않게). */
const DIRECT_RESCAN_MAX_FRAMES = 600;

const outlines = new Set<SelectionOutline>();

/** Registered outlines, lowest `order` first (linked equipment under the selection). */
export function registeredOutlines() {
  return [...outlines].sort((a, b) => a.order - b.order);
}

/** True when at least one outline has a non-empty selection mask. */
export function hasActiveOutlines() {
  for (const outline of outlines) if (outline.active) return true;
  return false;
}

/**
 * Screen-space silhouette of the visible part of the selected object (union of all its meshes).
 * A mask pass draws only the selected meshes, depth-tested against the scene so occluded
 * surfaces are excluded; a signed-distance stroke of that mask produces a thin white core
 * with a sky-blue line on each side of the silhouette, including depth creases inside the
 * selection (e.g. rack posts in front of shelves).
 * Several instances (selection + linked equipment) can be active at once, each with its own colour.
 */
export class SelectionOutline {
  /** Kept for API compatibility; the silhouette is composited in a post pass, not as 3D lines. */
  readonly root = new Group();
  /** Lower draws first. Selection uses 1 so it sits above the linked (orange) outline. */
  order = 0;
  readonly glow = new Color();
  readonly core = new Color();
  readonly maskScene = new Scene();

  private selected: string | null = null;
  /** Non-instanced meshes of the selection (scanner, door, AMR lamps, skinned parts). */
  private direct: Mesh[] = [];
  private directAge = 0;
  /** Frames until the next full-scene find; 0 = scan on the next sync (right after a selection change). */
  private directInterval = 0;
  /** Selected equipment roots from the last full find; walked every frame so newly visible tiles join the mask. */
  private selectedRoots: Object3D[] = [];
  private proxies = new Map<Mesh, Mesh>();
  /**
   * One InstancedMesh per source geometry for SceneInstances-batched meshes (array/group
   * members share geometry). Avoids creating a proxy Mesh — and a WebGPU render object —
   * for every selected piece.
   */
  private batches = new Map<BufferGeometry, { proxy: InstancedMesh; sources: Mesh[]; capacity: number }>();
  /**
   * Proxy geometry per source geometry, kept across deselect / reselect so selecting again does not clone
   * and upload the buffers anew. Freed when the source geometry is disposed, or with this outline.
   */
  private geometries = new Map<BufferGeometry, BufferGeometry>();
  private sceneRoot: Object3D | null = null;

  /** `color`: outline side colour (default: sky blue). Linked equipment passes its own colour. */
  constructor(color: ColorRepresentation = OUTLINE_COLOR) {
    this.glow.set(color);
    if (this.glow.getHex() === OUTLINE_COLOR) this.core.set(OUTLINE_CORE_COLOR);
    else this.core.copy(this.glow).lerp(new Color(0xffffff), OUTLINE_CORE_MIX);
    this.maskScene.matrixWorldAutoUpdate = false;
  }

  /**
   * 합성 패스가 이 아웃라인을 보도록 등록한다. 생성자가 아니라 마운트 effect 에서 호출한다:
   * StrictMode / Fast Refresh 는 effect 를 해제 후 같은 인스턴스로 다시 실행하므로, 생성자 등록만 두면
   * dispose() 이후 레지스트리에서 영구히 빠져 아웃라인이 아예 그려지지 않는다.
   */
  attach() {
    outlines.add(this);
  }

  get active() {
    if (this.selected === null) return false;
    for (const proxy of this.proxies.values()) if (proxy.visible) return true;
    for (const batch of this.batches.values()) if (batch.proxy.visible) return true;
    return false;
  }

  /** Mask / composite materials, for the startup program warm-up. */
  warmupMaterials() {
    return outlineWarmupMaterials();
  }

  /** `ids`: every selected scene object / box (multi-select outlines all of them). */
  sync(instances: SceneInstances, ids: readonly string[], _resolution: Vector2) {
    const key = ids.length ? ids.join("|") : null;
    if (key !== this.selected) {
      // Keep proxies in the mask scene (hidden). Recreating them on every group
      // select would rebuild WebGPU render objects and hitch even when geometries
      // are already cached.
      this.selected = key;
      this.directAge = 0;
      this.directInterval = 0;
      this.selectedRoots = [];
    }
    this.hideProxies();
    if (!key) {
      this.evictOrphans();
      return;
    }

    let top: Object3D = instances.root;
    while (top.parent) top = top.parent;
    this.sceneRoot = top;

    instances.forEachSelectedGeometry(ids, this.addBatch);
    // Full-scene find is periodic (late-loaded meshes). Visibility under the selected
    // roots is re-collected every frame so pool tiles that turn visible mid-drag join the mask.
    if (++this.directAge > this.directInterval) {
      this.collectDirect(ids, true);
      this.directInterval = this.directInterval
        ? Math.min(this.directInterval * 2, DIRECT_RESCAN_MAX_FRAMES)
        : DIRECT_RESCAN_FIRST_FRAMES;
    } else {
      this.collectDirect(ids, false);
    }
    for (const mesh of this.direct) if (mesh.visible && mesh.parent) this.add(mesh);
    this.evictOrphans();
  }

  /** Copy world matrices (and morph weights) just before the mask pass. */
  prepareMask() {
    for (const [source, proxy] of this.proxies) {
      if (!proxy.visible) continue;
      proxy.matrixWorld.copy(source.matrixWorld);
      if (isInstanced(source) && isInstanced(proxy)) syncInstanceMatrices(source, proxy);
      const from = source.morphTargetInfluences;
      const to = proxy.morphTargetInfluences;
      if (from && to) for (let i = 0; i < from.length && i < to.length; i++) to[i] = from[i];
    }
    for (const batch of this.batches.values()) {
      if (!batch.proxy.visible) continue;
      batch.proxy.matrix.identity();
      batch.proxy.matrixWorld.identity();
      batch.proxy.count = batch.sources.length;
      for (let i = 0; i < batch.sources.length; i++) batch.proxy.setMatrixAt(i, batch.sources[i].matrixWorld);
      batch.proxy.instanceMatrix.needsUpdate = true;
    }
  }

  applyMaskMaterial(material: Mesh["material"]) {
    for (const proxy of this.proxies.values()) proxy.material = material;
    for (const batch of this.batches.values()) batch.proxy.material = material;
  }

  /**
   * Meshes under each selected `userData.sceneId` group, including model-local InstancedMesh
   * (AS/RS posts/decks, GLB instancing). SceneInstances already hides and reports source meshes
   * via forEachSelected; those hidden sources are added there, not here. Helper overlays tagged
   * `userData.noOutline` and transparent meshes (range discs, beams) are skipped; nested objects
   * with another sceneId are not descended.
   */
  private collectDirect(ids: readonly string[], full: boolean) {
    this.direct = [];
    const wanted = new Set(ids);
    const collect = (node: Object3D, id: string) => {
      if (!node.visible || node.userData.noOutline) return;
      if (node.userData.sceneId && node.userData.sceneId !== id) return;
      if (node instanceof Mesh) {
        if (isOutlineSource(node)) this.direct.push(node);
      }
      for (const child of node.children) collect(child, id);
    };
    if (!full && this.selectedRoots.length) {
      for (const root of this.selectedRoots) {
        if (!root.parent || !root.visible) continue;
        const id = root.userData.sceneId as string | undefined;
        if (id && wanted.has(id) && !root.userData.cargo) collect(root, id);
      }
      if (this.direct.length) return;
    }
    this.directAge = 0;
    this.selectedRoots = [];
    const missing = new Set(wanted);
    // Editor groups are already keyed by scene id — skip a full-graph walk when they cover the selection.
    for (const id of ids) {
      const root = editableGroups.get(id);
      if (!root || !root.parent || !root.visible || root.userData.cargo) continue;
      this.selectedRoots.push(root);
      collect(root, id);
      missing.delete(id);
    }
    if (!missing.size || !this.sceneRoot) return;
    const find = (node: Object3D) => {
      if (!missing.size || node === this.root || node === this.maskScene) return;
      const id = node.userData.sceneId as string | undefined;
      if (id && missing.has(id) && !node.userData.cargo) {
        this.selectedRoots.push(node);
        collect(node, id);
        missing.delete(id);
        return;
      }
      for (const child of node.children) find(child);
    };
    find(this.sceneRoot);
  }

  private add = (source: Mesh) => {
    if (!isOutlineSource(source)) return;
    let proxy = this.proxies.get(source);
    if (!proxy) {
      proxy = createProxy(source, this.proxyGeometry(source.geometry));
      this.proxies.set(source, proxy);
      this.maskScene.add(proxy);
    } else if (!proxy.parent) {
      this.maskScene.add(proxy);
    }
    proxy.visible = true;
  };

  private addBatch = (geometry: BufferGeometry, sources: Mesh[]) => {
    const usable = sources.filter(isOutlineSource);
    if (!usable.length) return;
    let batch = this.batches.get(geometry);
    if (!batch || batch.capacity < usable.length) {
      const capacity = 2 ** Math.ceil(Math.log2(Math.max(16, usable.length)));
      if (batch) {
        batch.proxy.removeFromParent();
        batch.proxy.dispose();
      }
      const proxy = new InstancedMesh(this.proxyGeometry(geometry), maskPlaceholder(), capacity);
      proxy.instanceMatrix.setUsage(DynamicDrawUsage);
      proxy.matrixAutoUpdate = false;
      proxy.matrixWorldAutoUpdate = false;
      proxy.frustumCulled = false;
      proxy.castShadow = false;
      proxy.receiveShadow = false;
      proxy.raycast = () => {};
      this.maskScene.add(proxy);
      batch = { proxy, sources: usable, capacity };
      this.batches.set(geometry, batch);
    } else {
      batch.sources = usable;
      if (!batch.proxy.parent) this.maskScene.add(batch.proxy);
    }
    batch.proxy.count = usable.length;
    batch.proxy.visible = true;
  };

  private hideProxies() {
    for (const proxy of this.proxies.values()) proxy.visible = false;
    for (const batch of this.batches.values()) {
      batch.proxy.visible = false;
      batch.proxy.count = 0;
      batch.sources = [];
    }
  }

  /** Drop proxies whose source mesh has left the scene; keep hidden ones for the next select. */
  private evictOrphans() {
    for (const [source, proxy] of this.proxies) {
      if (source.parent) continue;
      proxy.removeFromParent();
      this.proxies.delete(source);
    }
  }

  private proxyGeometry(source: BufferGeometry) {
    let copy = this.geometries.get(source);
    if (!copy) {
      // Own copy: WebGPU frees a geometry's GPU buffers when its last render object goes away, so a proxy
      // sharing the source's geometry could destroy buffers the scene (or an instanced batch) still draws.
      copy = source.clone();
      this.geometries.set(source, copy);
      source.addEventListener("dispose", this.onSourceDispose);
    }
    return copy;
  }

  private onSourceDispose = (event: { target: BufferGeometry }) => {
    const source = event.target;
    source.removeEventListener("dispose", this.onSourceDispose);
    this.geometries.get(source)?.dispose();
    this.geometries.delete(source);
    const batch = this.batches.get(source);
    if (batch) {
      batch.proxy.removeFromParent();
      batch.proxy.dispose();
      this.batches.delete(source);
    }
  };

  /** Drop every proxy. Cached geometries stay unless `dispose()` runs. */
  private clear() {
    for (const proxy of this.proxies.values()) proxy.removeFromParent();
    for (const batch of this.batches.values()) {
      batch.proxy.removeFromParent();
      batch.proxy.dispose();
    }
    this.maskScene.clear();
    this.proxies.clear();
    this.batches.clear();
  }

  /** 등록 해제 + 프록시 정리. 이후 attach() 로 다시 등록할 수 있다. */
  dispose() {
    outlines.delete(this);
    this.clear();
    this.selected = null;
    this.direct = [];
    this.selectedRoots = [];
    for (const [source, copy] of this.geometries) {
      source.removeEventListener("dispose", this.onSourceDispose);
      copy.dispose();
    }
    this.geometries.clear();
  }
}

const placeholderMaterial = new MeshBasicMaterial();
placeholderMaterial.name = "SelectionOutline.placeholder";

function maskPlaceholder() {
  return placeholderMaterial;
}

function isInstanced(mesh: Mesh): mesh is InstancedMesh {
  return (mesh as InstancedMesh).isInstancedMesh === true;
}

/** True when this node or an ancestor is tagged to stay out of the selection mask (flow arrows, gizmos). */
function hasNoOutline(node: Object3D) {
  for (let cursor: Object3D | null = node; cursor; cursor = cursor.parent) {
    if (cursor.userData.noOutline) return true;
  }
  return false;
}

function syncInstanceMatrices(source: InstancedMesh, proxy: InstancedMesh) {
  proxy.count = source.count;
  proxy.instanceMatrix.copy(source.instanceMatrix);
  proxy.instanceMatrix.needsUpdate = true;
}

function isOutlineSource(node: Mesh) {
  if (hasNoOutline(node)) return false;
  if (isInstanced(node) && node.count <= 0) return false;
  const materials = Array.isArray(node.material) ? node.material : [node.material];
  // Any transparent material is a helper/decal (range discs, beams, blob shadows such as rail_shadow,
  // which is transparent at opacity 1): drawing it would outline a rectangle on the floor.
  return !materials.some((m) => m && m.transparent);
}

function createProxy(source: Mesh, geometry: BufferGeometry) {
  if (isInstanced(source)) {
    const proxy = new InstancedMesh(geometry, source.material, Math.max(1, source.count));
    proxy.matrixAutoUpdate = false;
    proxy.matrixWorldAutoUpdate = false;
    proxy.frustumCulled = false;
    proxy.castShadow = false;
    proxy.receiveShadow = false;
    proxy.raycast = () => {};
    syncInstanceMatrices(source, proxy);
    return proxy;
  }
  const skinned = (source as SkinnedMesh).isSkinnedMesh === true;
  const proxy = skinned ? new SkinnedMesh(geometry) : new Mesh(geometry);
  if (skinned) {
    const src = source as SkinnedMesh;
    if (src.skeleton) (proxy as SkinnedMesh).bind(src.skeleton, src.bindMatrix);
    (proxy as SkinnedMesh).bindMode = src.bindMode;
  }
  if (source.morphTargetInfluences) proxy.morphTargetInfluences = source.morphTargetInfluences.slice();
  proxy.matrixAutoUpdate = false;
  proxy.matrixWorldAutoUpdate = false;
  proxy.frustumCulled = false;
  proxy.castShadow = false;
  proxy.receiveShadow = false;
  proxy.raycast = () => {};
  return proxy;
}

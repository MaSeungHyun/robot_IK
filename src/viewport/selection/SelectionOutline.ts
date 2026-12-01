import {
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  Scene,
  SkinnedMesh,
  type ColorRepresentation,
  type Object3D,
  type Vector2,
} from "three";
import type { SceneInstances } from "@/viewport/instancing/SceneInstances";
import { outlineWarmupMaterials } from "@/viewport/selection/SilhouetteOutlinePass";

/** 선택 아웃라인 글로우 색 (채도 있는 딥 블루 후광). */
export const OUTLINE_COLOR = 0x2a6bff;

/** 보이는 실루엣 코어 색 (얇고 선명한 라이트 시안, 거의 흰색에 가깝게 빛남). */
export const OUTLINE_CORE_COLOR = 0xd8f4ff;

/** 커스텀 아웃라인 색을 코어로 밝힐 때 흰색으로 섞는 비율. */
export const OUTLINE_CORE_MIX = 0.55;

/** 코어 선 두께 (CSS 픽셀). 얇고 선명하게. */
export const OUTLINE_CORE_WIDTH_PX = 3.5;

/** 글로우 후광 두께 (CSS 픽셀). 코어보다 넓고 부드럽게 바깥으로 번지게. */
export const OUTLINE_GLOW_WIDTH_PX = 36;

/** 보이는 실루엣 글로우 불투명도. */
export const OUTLINE_GLOW_OPACITY = 1;

/** 글로우 디스크 가중 샤프니스. 낮을수록 바깥 링이 살아 폴오프가 부드럽다. */
export const OUTLINE_GLOW_SHARP = 1.35;

/** 글로우 커버리지 게인. */
export const OUTLINE_GLOW_GAIN = 2.8;

/**
 * 가산 글로우를 부드럽게 클램프하는 계수. 0이면 순수 가산(흰색으로 클립), 1이면 스크린 블렌드.
 * 글로우는 이 값으로 블루 채도를 유지하고, 코어는 OUTLINE_CORE_ADD_CLAMP로 더 밝게 더한다.
 */
export const OUTLINE_ADD_CLAMP = 0.8;

/** 코어 가산 클램프. 글로우보다 낮춰 라이트 시안 선이 밝게 보이게 한다. */
export const OUTLINE_CORE_ADD_CLAMP = 0.25;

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
 * surfaces are excluded; edge-detect / dilate of that mask produces a bright core line and a
 * soft glow outside the outer silhouette. Interior mesh edges are not drawn.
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
   * Proxy geometry per source geometry, kept across deselect / reselect so selecting again does not clone
   * and upload the buffers anew. Freed when the source geometry is disposed, or with this outline.
   */
  private geometries = new Map<BufferGeometry, BufferGeometry>();
  private sceneRoot: Object3D | null = null;

  /** `color`: outline colour (default: neon cyan-blue). Linked equipment passes its own colour. */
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
    return this.selected !== null && this.proxies.size > 0;
  }

  /** Mask / composite materials, for the startup program warm-up. */
  warmupMaterials() {
    return outlineWarmupMaterials();
  }

  /** `ids`: every selected scene object / box (multi-select outlines all of them). */
  sync(instances: SceneInstances, ids: readonly string[], _resolution: Vector2) {
    const key = ids.length ? ids.join("|") : null;
    if (key !== this.selected) {
      this.clear();
      this.selected = key;
      this.directAge = 0;
      this.directInterval = 0;
      this.selectedRoots = [];
    }
    if (!key) return;

    let top: Object3D = instances.root;
    while (top.parent) top = top.parent;
    this.sceneRoot = top;

    for (const proxy of this.proxies.values()) proxy.visible = false;
    for (const id of ids) instances.forEachSelected(id, this.add);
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
    for (const [source, proxy] of this.proxies)
      if (!proxy.visible) {
        // Geometry stays cached in `geometries` (shared with later selections).
        proxy.removeFromParent();
        this.proxies.delete(source);
      }
  }

  /** Copy world matrices (and morph weights) just before the mask pass. */
  prepareMask() {
    for (const [source, proxy] of this.proxies) {
      if (!proxy.visible) continue;
      proxy.matrixWorld.copy(source.matrixWorld);
      const from = source.morphTargetInfluences;
      const to = proxy.morphTargetInfluences;
      if (from && to) for (let i = 0; i < from.length && i < to.length; i++) to[i] = from[i];
    }
  }

  applyMaskMaterial(material: Mesh["material"]) {
    for (const proxy of this.proxies.values()) proxy.material = material;
  }

  /**
   * Real (non-instanced) meshes under each selected `userData.sceneId` group. Instanced sources are
   * hidden (visible=false) and skipped; helper overlays tagged `userData.noOutline` and transparent
   * meshes (range discs, beams) are skipped; nested objects with another sceneId are not descended.
   */
  private collectDirect(ids: readonly string[], full: boolean) {
    this.direct = [];
    const wanted = new Set(ids);
    const collect = (node: Object3D, id: string) => {
      if (!node.visible || node.userData.noOutline) return;
      if (node.userData.sceneId && node.userData.sceneId !== id) return;
      if (node instanceof Mesh && !(node instanceof InstancedMesh)) {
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
    if (!this.sceneRoot) return;
    this.directAge = 0;
    this.selectedRoots = [];
    const find = (node: Object3D) => {
      if (node === this.root || node === this.maskScene) return;
      const id = node.userData.sceneId as string | undefined;
      if (id && wanted.has(id) && !node.userData.cargo) {
        this.selectedRoots.push(node);
        collect(node, id);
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
    }
    proxy.visible = true;
  };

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
  };

  /** Drop the proxies (selection changed); their cached geometries are kept for the next selection. */
  private clear() {
    for (const proxy of this.proxies.values()) proxy.removeFromParent();
    this.maskScene.clear();
    this.proxies.clear();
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

function isOutlineSource(node: Mesh) {
  if (node.userData.noOutline) return false;
  const materials = Array.isArray(node.material) ? node.material : [node.material];
  // Any transparent material is a helper/decal (range discs, beams, blob shadows such as rail_shadow,
  // which is transparent at opacity 1): drawing it would outline a rectangle on the floor.
  return !materials.some((m) => m && m.transparent);
}

function createProxy(source: Mesh, geometry: BufferGeometry) {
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

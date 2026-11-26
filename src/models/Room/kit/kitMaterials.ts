import { useEffect, useState } from "react";
import { useThree } from "@react-three/fiber";
import { DoubleSide, ImageLoader, LinearSRGBColorSpace, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from "three";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
// Exact copies of factory.glb "Enviroment" materials (images extracted byte-for-byte from the glb):
//  - "wall"     (Enviroment wall primitive): baseColor 15, normal 14, metallicRoughness 16, emission 13 x strength 3
//  - "BG_Floor" (Enviroment floor primitive): baseColor 20, normal 19, metallicRoughness 21, KHR_texture_transform scale 5, offset (0,-4)
// glTF textures are not flipped (flipY = false), so kit geometry carries the glb's raw UVs.
import wallColor from "@/assets/textures/room/factory_wall_atlas_color.webp?url";
import wallNormal from "@/assets/textures/room/factory_wall_atlas_normal.webp?url";
import wallMr from "@/assets/textures/room/factory_wall_atlas_mr.webp?url";
import wallEmissive from "@/assets/textures/room/factory_wall_atlas_emissive.webp?url";
import floorColor from "@/assets/textures/room/factory_floor_color.webp?url";
import floorNormal from "@/assets/textures/room/factory_floor_normal.webp?url";
import floorMr from "@/assets/textures/room/factory_floor_mr.webp?url";

export type KitMaterials = { wall: MeshStandardMaterial; floor: MeshStandardMaterial };

const loader = new ImageLoader();
/** 이미지는 세션에서 한 번만 내려받는다. 텍스처 · 재질 객체는 렌더러마다 따로 만든다 (아래 loadKit) */
const images = new Map<string, Promise<HTMLImageElement>>();
function loadImage(url: string) {
  let image = images.get(url);
  if (!image) images.set(url, (image = loader.loadAsync(url)));
  return image;
}

async function load(url: string, color: boolean, transform?: { repeat: number; offset: [number, number] }) {
  const texture = new Texture(await loadImage(url));
  texture.flipY = false;
  texture.colorSpace = color ? SRGBColorSpace : url === wallMr || url === floorMr ? LinearSRGBColorSpace : NoColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  if (transform) { texture.repeat.set(transform.repeat, transform.repeat); texture.offset.set(...transform.offset); }
  texture.needsUpdate = true;
  return texture;
}

/** 렌더러를 못 찾을 때(Canvas 밖) 쓰는 공용 키 */
const NO_OWNER = {};
/**
 * 렌더러(Canvas)마다 따로 만든 재질 · 텍스처. 렌더러를 WebGL <-> WebGPU 로 바꾸면 Canvas 가 새로 만들어지는데,
 * 이전 렌더러가 dispose 되거나 WebGPU 가 건드린 텍스처 · 재질을 새 렌더러가 그대로 물려받으면 벽 · 바닥이 안 보일 수 있다.
 */
const kits = new WeakMap<object, Promise<KitMaterials | null>>();
function loadKit(owner: object = NO_OWNER) {
  let kit = kits.get(owner);
  if (!kit) {
    kit = (async () => {
      const floorT = { repeat: 5, offset: [0, -4] as [number, number] };
      const [wc, wn, wm, we, fc, fn, fm] = await Promise.all([
        load(wallColor, true), load(wallNormal, false), load(wallMr, false), load(wallEmissive, true),
        load(floorColor, true, floorT), load(floorNormal, false, floorT), load(floorMr, false, floorT),
      ]);
      const wall = new MeshStandardMaterial({ name: "wall", map: wc, normalMap: wn, metalnessMap: wm, roughnessMap: wm, metalness: 1, roughness: 1, emissive: 0xffffff, emissiveMap: we, emissiveIntensity: 3, side: DoubleSide });
      const floor = new MeshStandardMaterial({ name: "BG_Floor", map: fc, normalMap: fn, metalnessMap: fm, roughnessMap: fm, metalness: 1, roughness: 1, side: DoubleSide });
      return { wall, floor };
    })().catch(() => null);
    kits.set(owner, kit);
  }
  return kit;
}

/** Starts (or joins) this renderer's kit texture load; the startup warm-up calls this so the first template does not wait on it. */
export const preloadKitMaterials = loadKit;

/** This renderer's Enviroment kit materials, or null while loading / on the "performance" tier / if images fail (procedural fallback). */
export function useKitMaterials(): KitMaterials | null {
  const lowQuality = useViewportSettingsStore((state) => state.renderQuality === "performance");
  const gl = useThree((state) => state.gl);
  const [kit, setKit] = useState<KitMaterials | null>(null);
  useEffect(() => {
    if (lowQuality) return;
    let live = true;
    void loadKit(gl).then((value) => { if (live) setKit(value); });
    return () => { live = false; };
  }, [lowQuality, gl]);
  return lowQuality ? null : kit;
}

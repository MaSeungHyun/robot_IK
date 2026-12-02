import { AgXToneMapping, EquirectangularReflectionMapping, LinearSRGBColorSpace, type Texture } from "three";
import { EXRLoader } from "three/examples/jsm/loaders/EXRLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import hdrUrl from "@/assets/hdr/factory_hdr.exr?url";

/** AgX 노출. 렌더러·후처리 공통. */
const ENVIRONMENT_EXPOSURE = 1.0;

/**
 * 공장 프리셋 HDR(IBL) 강도.
 * punctual 공장 리그(HighBay 201.3, Process_Key 146.4, Dock_Daylight 477.5, Sun 1.0)와 겹치면
 * 이전 값 1.0은 과하게 밝아 보여, 절반으로 둔다.
 */
const FACTORY_ENVIRONMENT_INTENSITY = 1.0;

/**
 * 기본 프리셋 HDR 강도.
 * 비물리 단위 조명(앰비언트·키)과 맞추기 위해 공장 프리셋보다 낮게 둔다. (기존 0.4 유지)
 */
const DEFAULT_ENVIRONMENT_INTENSITY = 1;

/**
 * Single source of truth for the picture: HDR environment, tone mapping (AgX), exposure and output colour space,
 * for the default scene and the factory.glb lighting alike. WebGL tone-maps in the composer (PostProcessing
 * ToneMapping AGX, renderer stays NoToneMapping there); WebGPU has no composer and tone-maps in the renderer.
 * Default-scene lights (ambient 2 + key 2) are not physical units like the factory rig (LIGHT_SCALE), so the
 * environment is dimmed there to keep the same overall exposure instead of washing the scene out.
 */
export const SCENE_ENVIRONMENT = {
  toneMapping: AgXToneMapping,
  exposure: ENVIRONMENT_EXPOSURE,
  outputColorSpace: LinearSRGBColorSpace,
  /** scene.environmentIntensity per lighting preset. */
  environmentIntensity: { factory: FACTORY_ENVIRONMENT_INTENSITY, default: DEFAULT_ENVIRONMENT_INTENSITY },
} as const;

// EXR 디코딩은 세션당 한 번(~0.5 s). 반환값은 호출자 전용 복제본이며, 씬에서 내릴 때 dispose 해야 한다.
// 원본을 씬에 붙이면 Canvas 언마운트 때 R3F가 원본까지 해제해, 렌더러 전환 후 벽·바닥이 안 보인다.
let source: Promise<Texture> | null = null;
function loadEnvironmentSource() {
  source ??= new EXRLoader().loadAsync(hdrUrl).then((texture) => {
    texture.mapping = EquirectangularReflectionMapping;
    return texture;
  });
  return source;
}

/** 사용자가 불러온 .hdr/.exr 파일을 환경 텍스처로 만든다. 호출자가 dispose 한다. */
export async function loadEnvironmentFromFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  try {
    const loader = name.toLowerCase().endsWith(".exr") ? new EXRLoader() : new RGBELoader();
    const texture = await loader.loadAsync(url);
    texture.mapping = EquirectangularReflectionMapping;
    texture.needsUpdate = true;
    return texture;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 캐시된 EXR 원본을 복제한 텍스처. 호출자가 dispose 한다. */
export async function loadEnvironment() {
  const texture = (await loadEnvironmentSource()).clone();
  texture.needsUpdate = true;
  return texture;
}

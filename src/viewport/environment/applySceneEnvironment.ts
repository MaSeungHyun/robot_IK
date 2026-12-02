import { Uniform, type Material, type Scene, type ShaderMaterial, type WebGLRenderer } from "three";
import { isWebGPURenderer } from "@/viewport/renderer/createRenderer";
import { SCENE_ENVIRONMENT } from "@/viewport/environment/sceneEnvironmentConfig";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";

type EnvironmentRenderer = {
  toneMapping: number;
  toneMappingExposure: number;
  outputColorSpace: string;
};

type ComposerLike = {
  passes: ReadonlyArray<{ fullscreenMaterial?: Material }>;
};

function isShaderMaterial(material: Material): material is ShaderMaterial {
  return "uniforms" in material && !!material.uniforms;
}

/**
 * SCENE_ENVIRONMENT를 렌더러에 적용한다.
 * WebGL 후처리는 렌더러 톤매핑을 NoToneMapping으로 고정하므로, AgX는 WebGPU에서만 렌더러에 켤다.
 */
export function applyRendererEnvironment(gl: EnvironmentRenderer) {
  gl.toneMappingExposure = useViewportSettingsStore.getState().exposure;
  if (gl.outputColorSpace !== SCENE_ENVIRONMENT.outputColorSpace) {
    gl.outputColorSpace = SCENE_ENVIRONMENT.outputColorSpace;
  }
  if (isWebGPURenderer(gl) && gl.toneMapping !== SCENE_ENVIRONMENT.toneMapping) {
    gl.toneMapping = SCENE_ENVIRONMENT.toneMapping;
  }
}

/** 활성 프리셋의 HDR(IBL) 강도를 씬에 적용한다. */
export function applyEnvironmentIntensity(scene: Scene, preset: "factory" | "default") {
  scene.environmentIntensity = SCENE_ENVIRONMENT.environmentIntensity[preset] * useViewportSettingsStore.getState().hdrIntensity;
}

/**
 * WebGL EffectComposer의 AgX 패스에 노출을 넣는다.
 * three는 toneMappingExposure 유니폼을 머티리얼 refresh 때만 올려서,
 * gl.toneMappingExposure만 바꾸면 후처리 AgX에 반영되지 않는다.
 */
export function syncComposerExposure(gl: WebGLRenderer, composer: ComposerLike | null, exposure: number) {
  if (!composer) return;
  for (const pass of composer.passes) {
    const material = pass.fullscreenMaterial;
    if (!material || !isShaderMaterial(material)) continue;
    const current = material.uniforms.toneMappingExposure;
    // AgX 패스는 #include <tonemapping_pars_fragment>로 노출 유니폼을 넣는다. 컴파일 전 원본에도 이 문자열이 있다.
    const usesExposure = material.fragmentShader?.includes("tonemapping_pars_fragment") || material.fragmentShader?.includes("toneMappingExposure");
    if (!current && !usesExposure) continue;
    if (current && current.value === exposure) continue;
    if (current) current.value = exposure;
    else material.uniforms.toneMappingExposure = new Uniform(exposure);
    const recorded = (gl as unknown as { properties: { get(m: object): { uniformsList?: unknown } } }).properties.get(material);
    if (recorded) recorded.uniformsList = null;
    material.uniformsNeedUpdate = true;
  }
}

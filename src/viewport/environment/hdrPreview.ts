import { DataUtils, FloatType, HalfFloatType, type Texture } from "three";
import { loadCustomHdr } from "@/lib/storage/hdrFileStore";
import { loadEnvironment, loadEnvironmentFromFile } from "@/viewport/environment/sceneEnvironmentConfig";
import type { HdrSource } from "@/stores/useViewportSettingsStore";

export const HDR_PREVIEW_WIDTH = 320;
export const HDR_PREVIEW_HEIGHT = 160;

/** 소스별 미리보기 캐시. 불러온 파일은 리비전이 바뀌면 새로 만든다. */
const cache = new Map<string, Promise<string | null>>();

/** 등장방형(equirectangular) HDR 텍스처를 톤매핑한 작은 PNG data URL 로 만든다. GPU 를 쓰지 않는다. */
function toDataUrl(texture: Texture): string | null {
  const image = texture.image as { data?: ArrayLike<number>; width: number; height: number } | undefined;
  const data = image?.data;
  if (!image || !data) return null;
  const half = texture.type === HalfFloatType;
  if (!half && texture.type !== FloatType) return null;
  const { width, height } = image;
  const read = (index: number) => (half ? DataUtils.fromHalfFloat(data[index] as number) : (data[index] as number));

  const canvas = document.createElement("canvas");
  canvas.width = HDR_PREVIEW_WIDTH;
  canvas.height = HDR_PREVIEW_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const out = context.createImageData(HDR_PREVIEW_WIDTH, HDR_PREVIEW_HEIGHT);

  // 한 픽셀당 원본의 작은 블록을 평균해 선형 RGB 를 얻는다.
  const stepX = width / HDR_PREVIEW_WIDTH;
  const stepY = height / HDR_PREVIEW_HEIGHT;
  const linear = new Float32Array(HDR_PREVIEW_WIDTH * HDR_PREVIEW_HEIGHT * 3);
  let sum = 0;
  for (let y = 0; y < HDR_PREVIEW_HEIGHT; y += 1) {
    for (let x = 0; x < HDR_PREVIEW_WIDTH; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      const x0 = Math.floor(x * stepX);
      const y0 = Math.floor(y * stepY);
      for (let sy = y0; sy < Math.min(height, y0 + Math.max(1, Math.round(stepY))); sy += 1) {
        for (let sx = x0; sx < Math.min(width, x0 + Math.max(1, Math.round(stepX))); sx += 1) {
          const i = (sy * width + sx) * 4;
          r += read(i);
          g += read(i + 1);
          b += read(i + 2);
          count += 1;
        }
      }
      const o = (y * HDR_PREVIEW_WIDTH + x) * 3;
      linear[o] = r / count;
      linear[o + 1] = g / count;
      linear[o + 2] = b / count;
      sum += 0.2126 * linear[o] + 0.7152 * linear[o + 1] + 0.0722 * linear[o + 2];
    }
  }
  // 평균 밝기를 중간 회색(0.18)에 맞추는 자동 노출. 너무 어둡거나 밝은 HDR 도 형태가 보이게 한다.
  const mean = sum / (HDR_PREVIEW_WIDTH * HDR_PREVIEW_HEIGHT);
  const exposure = mean > 1e-6 ? 0.18 / mean : 1;
  for (let i = 0; i < HDR_PREVIEW_WIDTH * HDR_PREVIEW_HEIGHT; i += 1) {
    for (let c = 0; c < 3; c += 1) {
      const v = Math.max(0, linear[i * 3 + c] * exposure);
      const mapped = v / (1 + v); // Reinhard
      out.data[i * 4 + c] = Math.round(255 * Math.pow(mapped, 1 / 2.2));
    }
    out.data[i * 4 + 3] = 255;
  }
  context.putImageData(out, 0, 0);
  return canvas.toDataURL("image/png");
}

async function build(source: Exclude<HdrSource, "none">, name: string | null): Promise<string | null> {
  let texture: Texture | null = null;
  try {
    const stored = source === "custom" ? await loadCustomHdr() : null;
    // 씬과 같은 규칙: 기억한 이름과 다른 파일이거나 없으면 공장 HDR.
    if (stored && (!name || stored.name === name)) texture = await loadEnvironmentFromFile(stored.blob, stored.name);
    else texture = await loadEnvironment();
    return toDataUrl(texture);
  } catch {
    return null;
  } finally {
    texture?.dispose();
  }
}

/** 선택한 HDR 의 미리보기 이미지 (data URL). 없음이거나 읽지 못하면 null. */
export function getHdrPreview(source: HdrSource, revision: number, name: string | null): Promise<string | null> {
  if (source === "none") return Promise.resolve(null);
  const key = source === "custom" ? `custom:${revision}:${name ?? ""}` : "factory";
  let entry = cache.get(key);
  if (!entry) {
    entry = build(source, name);
    cache.set(key, entry);
    // 파일을 바꿔 불러오면 예전 리비전 미리보기는 버린다.
    if (source === "custom") for (const k of cache.keys()) if (k.startsWith("custom:") && k !== key) cache.delete(k);
  }
  return entry;
}

import {
  BufferAttribute,
  InstancedBufferAttribute,
  type BufferGeometry,
  type InterleavedBufferAttribute,
  type Object3D,
} from "three";

type Attribute = BufferAttribute | InterleavedBufferAttribute;
type TypedArray = ArrayLike<number> & { constructor: { BYTES_PER_ELEMENT: number; name: string } };

/** WebGPU 정점 버퍼의 stride / offset 정렬 단위 (byte) */
const VERTEX_ALIGN_BYTES = 4;

/** snorm / unorm 으로 읽을 수 있는 정수 배열의 최대값 (정규화 분모) */
const NORMALIZE_MAX: Record<string, number> = {
  Int8Array: 127,
  Uint8Array: 255,
  Int16Array: 32767,
  Uint16Array: 65535,
};

/** 부호 있는 정수 배열 (정규화 값이 -1 아래로 내려가면 -1 로 자른다) */
const SIGNED_ARRAYS = new Set(["Int8Array", "Int16Array"]);

/** itemSize 1 에서도 WebGPU 정점 포맷이 있는 32비트 배열 */
const ITEM_SIZE_1_ARRAYS = new Set(["Float32Array", "Int32Array", "Uint32Array"]);

/** 정규화 없이 WebGPU 가 읽는 배열 (8/16비트 정수는 별도 규칙으로 검사한다) */
const NATIVE_ARRAYS = new Set(["Float32Array", "Int32Array", "Uint32Array", "Float16Array"]);

/** 한 번 검사한 지오메트리. 같은 지오메트리는 다시 훑지 않는다 */
const checked = new WeakSet<BufferGeometry>();

/** 변환된 속성 한 건의 진단 정보 */
export interface ConvertedAttribute {
  name: string;
  arrayType: string;
  itemSize: number;
  normalized: boolean;
  interleaved: boolean;
  reason: string;
}

/** WebGPU(three) 가 정점 포맷을 만들 수 없는 이유. 문제 없으면 null */
function unsupportedReason(attribute: Attribute): string | null {
  const array = attribute.array as unknown as TypedArray;
  const type = array.constructor.name;
  const bytes = array.constructor.BYTES_PER_ELEMENT;
  const small = type in NORMALIZE_MAX;
  const { itemSize, normalized } = attribute;
  const interleaved = (attribute as InterleavedBufferAttribute).isInterleavedBufferAttribute === true;

  if (!small && !NATIVE_ARRAYS.has(type)) return `지원하지 않는 배열 타입 (${type})`;
  if (itemSize === 1 && !ITEM_SIZE_1_ARRAYS.has(type)) return "itemSize 1 은 32비트 배열만 지원";
  if (normalized && !small) return `normalized 는 8/16비트 정수만 지원 (${type})`;

  if (small) {
    if (!interleaved) {
      if ((bytes * itemSize) % VERTEX_ALIGN_BYTES !== 0) return `${bytes * itemSize}바이트 정점이 4바이트 정렬이 아님`;
    } else {
      const { data, offset } = attribute as InterleavedBufferAttribute;
      const stride = data.stride * bytes;
      const paddedSize = Math.ceil((bytes * itemSize) / VERTEX_ALIGN_BYTES) * VERTEX_ALIGN_BYTES;
      if (stride % VERTEX_ALIGN_BYTES !== 0) return "interleaved stride 가 4바이트 정렬이 아님";
      if ((offset * bytes) % VERTEX_ALIGN_BYTES !== 0) return "interleaved offset 이 4바이트 정렬이 아님";
      if (offset * bytes + paddedSize > stride) return "패딩된 포맷이 stride 를 넘음";
    }
  }
  return null;
}

/** 정규화 정수를 -1..1 / 0..1 실수로 되돌린다 (비정규화 값은 그대로) */
function dequantize(value: number, type: string, normalized: boolean): number {
  if (!normalized) return value;
  const max = NORMALIZE_MAX[type];
  if (!max) return value;
  const scaled = value / max;
  return SIGNED_ARRAYS.has(type) ? Math.max(scaled, -1) : scaled;
}

/** Float32 · 비정규화 · 비인터리브 속성으로 복사한다 (instanced 속성은 meshPerAttribute 유지) */
function toFloat32(attribute: Attribute): BufferAttribute {
  const array = attribute.array as unknown as TypedArray;
  const type = array.constructor.name;
  const { itemSize, normalized, count } = attribute;
  const interleaved = (attribute as InterleavedBufferAttribute).isInterleavedBufferAttribute === true;
  const stride = interleaved ? (attribute as InterleavedBufferAttribute).data.stride : itemSize;
  const offset = interleaved ? (attribute as InterleavedBufferAttribute).offset : 0;

  const out = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < itemSize; k++) out[i * itemSize + k] = dequantize(array[i * stride + offset + k], type, normalized);

  const instancedData = interleaved ? (attribute as InterleavedBufferAttribute).data : null;
  const perAttribute =
    (attribute as InstancedBufferAttribute).isInstancedBufferAttribute === true
      ? (attribute as InstancedBufferAttribute).meshPerAttribute
      : (instancedData as unknown as { isInstancedInterleavedBuffer?: boolean; meshPerAttribute: number } | null)
          ?.isInstancedInterleavedBuffer
        ? (instancedData as unknown as { meshPerAttribute: number }).meshPerAttribute
        : null;

  const result = perAttribute === null ? new BufferAttribute(out, itemSize, false) : new InstancedBufferAttribute(out, itemSize, false, perAttribute);
  result.name = attribute.name;
  return result;
}

/**
 * Makes a geometry's vertex attributes acceptable to three's WebGPURenderer (a single pass per geometry, cached):
 *  - Float32 / Int32 / Uint32 / Float64 with `normalized = true`  -> normalized false (the data is already real values)
 *  - itemSize 1 with 8/16-bit data (WebGPU has no x1 for those)   -> Float32
 *  - 8/16-bit data whose vertex bytes are not 4-aligned (x3 ...)   -> Float32 (dequantized when normalized)
 *  - interleaved 8/16-bit data with a bad stride / offset         -> Float32 (de-interleaved)
 *  - Uint8 index                                                   -> Uint16
 * Attributes WebGPU already reads (gltfpack snorm8x4 normals, unorm16x2 uvs ...) are left alone, so the memory savings stay.
 * Harmless for WebGL: the converted data is the same values. Returns what was converted (empty when nothing).
 */
export function sanitizeGeometryForWebGPU(geometry: BufferGeometry, label = ""): ConvertedAttribute[] {
  if (checked.has(geometry)) return [];
  checked.add(geometry);

  const converted: ConvertedAttribute[] = [];
  const fix = (name: string, attribute: Attribute): Attribute => {
    const reason = unsupportedReason(attribute);
    if (!reason) return attribute;
    const array = attribute.array as unknown as TypedArray;
    converted.push({
      name,
      arrayType: array.constructor.name,
      itemSize: attribute.itemSize,
      normalized: attribute.normalized,
      interleaved: (attribute as InterleavedBufferAttribute).isInterleavedBufferAttribute === true,
      reason,
    });
    // 이미 실수 배열인데 normalized 만 켜진 경우는 복사 없이 플래그만 끈다 (BufferAttribute 한정)
    if (array.constructor.name === "Float32Array" && attribute.normalized && !(attribute as InterleavedBufferAttribute).isInterleavedBufferAttribute && attribute.itemSize > 1) {
      attribute.normalized = false;
      return attribute;
    }
    return toFloat32(attribute);
  };

  for (const name of Object.keys(geometry.attributes)) {
    const next = fix(name, geometry.attributes[name]);
    if (next !== geometry.attributes[name]) geometry.setAttribute(name, next as BufferAttribute);
  }
  const morphs = geometry.morphAttributes as Record<string, Attribute[]>;
  for (const name of Object.keys(morphs)) morphs[name] = morphs[name].map((attribute, i) => fix(`${name}[${i}]`, attribute));
  if (geometry.index && geometry.index.array instanceof Uint8Array) {
    geometry.setIndex(new BufferAttribute(new Uint16Array(geometry.index.array), 1));
    converted.push({ name: "index", arrayType: "Uint8Array", itemSize: 1, normalized: false, interleaved: false, reason: "Uint8 index 는 WebGPU 에서 지원하지 않음" });
  }

  if (import.meta.env.DEV && converted.length)
    console.info(`[webgpu] 정점 속성 변환${label ? ` (${label})` : ""}`, converted);
  return converted;
}

/** Applies sanitizeGeometryForWebGPU to every mesh / line / points geometry under `root`. */
export function sanitizeObjectForWebGPU(root: Object3D, label = ""): void {
  root.traverse((node) => {
    const geometry = (node as { geometry?: BufferGeometry }).geometry;
    if (geometry?.isBufferGeometry) sanitizeGeometryForWebGPU(geometry, label || node.name);
  });
}

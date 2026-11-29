// 사용자 ioniq.glb 에서 4개 도어 외판(차체 셸 안의 연결 성분)만 떼어 src/demo/models/IoniqDoor_{FL,FR,RL,RR}.glb 로 쓴다.
//   node scripts/extract-ioniq-doors.mjs [ioniq.glb 경로]
// ioniq.glb 는 차체 셸(car_shader)이 한 메시이므로 정점 위치로 용접한 뒤 삼각형 연결 성분으로 나누고, 크기·위치로 도어 4개를 고른다.
// 좌표 변환: ioniq(앞 = -X, 폭 = Z, 노드 scale 0.1 + translate) -> 라인 규약(앞 = +Z, 오른쪽 = +X, 차 중심이 원점, 바닥 y = 0).
// 각 GLB 의 원점 = 도어 윗변 중심(로봇 흡착 지점), 도어는 차에 장착된 방향 그대로다. 차 좌표계의 장착 위치는 출력 표를 DOORS 상수에 옮긴다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then((buf) => { this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(buf).toString("base64")}`; this.onloadend?.(); }); }
};
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = process.argv[2] ?? path.join(os.homedir(), "Desktop/ioniq.glb");
const buffer = fs.readFileSync(file);
const jsonLength = buffer.readUInt32LE(12), gltf = JSON.parse(buffer.subarray(20, 20 + jsonLength).toString()), bin = 28 + jsonLength;
const node = gltf.nodes.find((n) => n.name === "desirefx.me_056"); // car_shader 차체 셸
if (!node) throw new Error("차체 셸 메시(desirefx.me_056)를 찾지 못했습니다");
const prim = gltf.meshes[node.mesh].primitives[0];
const access = (index) => { const a = gltf.accessors[index], v = gltf.bufferViews[a.bufferView]; return { a, stride: v.byteStride, off: bin + (v.byteOffset || 0) + (a.byteOffset || 0) }; };
const pos = access(prim.attributes.POSITION), nor = access(prim.attributes.NORMAL), idx = access(prim.indices);
const count = pos.a.count;
const P = new Float32Array(count * 3), N = new Float32Array(count * 3), I = new Uint32Array(idx.a.count);
for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) { P[i * 3 + k] = buffer.readFloatLE(pos.off + i * (pos.stride || 12) + k * 4); N[i * 3 + k] = buffer.readFloatLE(nor.off + i * (nor.stride || 12) + k * 4); }
for (let i = 0; i < I.length; i++) I[i] = idx.a.componentType === 5125 ? buffer.readUInt32LE(idx.off + i * 4) : buffer.readUInt16LE(idx.off + i * 2);

// ioniq 정점 -> 라인 규약 좌표
const s = node.scale?.[0] ?? 1, t = node.translation ?? [0, 0, 0];
const CENTER_X = 0.05, CENTER_Z = 0.43; // 차 중심 (ioniq 월드)
const toLine = (x, y, z) => [z * s + t[2] - CENTER_Z, y * s + t[1], -(x * s + t[0] - CENTER_X)];
const nToLine = (x, y, z) => [z, y, -x];

// 위치 용접 + 연결 성분
const key = new Map(), weld = new Int32Array(count);
for (let i = 0; i < count; i++) { const k = `${Math.round(P[i * 3] * 1e4)},${Math.round(P[i * 3 + 1] * 1e4)},${Math.round(P[i * 3 + 2] * 1e4)}`; let w = key.get(k); if (w === undefined) { w = key.size; key.set(k, w); } weld[i] = w; }
const parent = Int32Array.from({ length: key.size }, (_, i) => i);
const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
for (let q = 0; q < I.length; q += 3) { const a = find(weld[I[q]]); parent[find(weld[I[q + 1]])] = a; parent[find(weld[I[q + 2]])] = a; }
const comps = new Map();
for (let q = 0; q < I.length; q += 3) {
  const r = find(weld[I[q]]);
  let c = comps.get(r);
  if (!c) { c = { tris: [], min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }; comps.set(r, c); }
  c.tris.push(q);
  for (let v = 0; v < 3; v++) { const p = toLine(P[I[q + v] * 3], P[I[q + v] * 3 + 1], P[I[q + v] * 3 + 2]); for (let k = 0; k < 3; k++) { c.min[k] = Math.min(c.min[k], p[k]); c.max[k] = Math.max(c.max[k], p[k]); } }
}
// 도어: 옆면(|X| > 0.7) 에 붙은 얇은 판(두께 < 0.2) 중 길이 1.1~1.3 m · 높이 0.6~0.8 m 인 것 4개
const doors = [...comps.values()].filter((c) => {
  const size = c.max.map((v, k) => v - c.min[k]);
  return Math.min(Math.abs(c.min[0]), Math.abs(c.max[0])) > 0.7 && size[0] < 0.2 && size[2] > 1.1 && size[2] < 1.3 && size[1] > 0.6 && size[1] < 0.8;
});
if (doors.length !== 4) throw new Error(`도어 후보 ${doors.length}개 (4개여야 합니다)`);

const paint = new THREE.MeshStandardMaterial({ color: "#e9edf2", metalness: 0.55, roughness: 0.3 });
paint.name = "paint";
const glass = new THREE.MeshStandardMaterial({ color: "#1b2530", metalness: 0.8, roughness: 0.15 });
glass.name = "glass";
const table = [];
for (const c of doors) {
  const rightSide = (c.min[0] + c.max[0]) / 2 > 0;
  const centerZ = (c.min[2] + c.max[2]) / 2, isFront = centerZ > 0;
  const name = `${isFront ? "F" : "R"}${rightSide ? "R" : "L"}`;
  const origin = [(c.min[0] + c.max[0]) / 2, c.max[1], centerZ]; // 윗변 중심
  const positions = new Float32Array(c.tris.length * 9), normals = new Float32Array(c.tris.length * 9);
  c.tris.forEach((q, ti) => {
    for (let v = 0; v < 3; v++) {
      const vi = I[q + v], p = toLine(P[vi * 3], P[vi * 3 + 1], P[vi * 3 + 2]), n = nToLine(N[vi * 3], N[vi * 3 + 1], N[vi * 3 + 2]);
      for (let k = 0; k < 3; k++) { positions[ti * 9 + v * 3 + k] = p[k] - origin[k]; normals[ti * 9 + v * 3 + k] = n[k]; }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  const scene = new THREE.Scene();
  scene.name = "Scene";
  const door = new THREE.Group();
  door.name = `IoniqDoor_${name}`;
  const skin = new THREE.Mesh(geometry, paint);
  skin.name = "Skin";
  door.add(skin);
  // 창 개구부 뒤에 어두운 유리판 (외판은 창 구멍이 뚫려 있다)
  const h = c.max[1] - c.min[1], len = c.max[2] - c.min[2], thick = c.max[0] - c.min[0];
  const pane = new THREE.Mesh(new THREE.BoxGeometry(0.012, h * 0.36, len * 0.84), glass);
  pane.position.set((c.min[0] + c.max[0]) / 2 - origin[0], -h * 0.2, 0);
  pane.name = "Glass";
  door.add(pane);
  scene.add(door);
  scene.updateMatrixWorld(true);
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true });
  fs.mkdirSync(path.join(root, "src/demo/models"), { recursive: true });
  fs.writeFileSync(path.join(root, `src/demo/models/IoniqDoor_${name}.glb`), Buffer.from(glb));
  table.push({ name, tris: c.tris.length, size: [thick, h, len].map((v) => +v.toFixed(3)), mount: origin.map((v) => +v.toFixed(3)), kb: Math.round(glb.byteLength / 1024) });
}
table.sort((a, b) => a.name.localeCompare(b.name));
console.table(table.map((d) => ({ door: d.name, 삼각형: d.tris, "두께 x 높이 x 길이(m)": d.size.join(" x "), "장착 윗변 중심 (X, Y, Z)": d.mount.join(", "), KB: d.kb })));
const overall = [...comps.values()].reduce((a, c) => ({ min: a.min.map((v, k) => Math.min(v, c.min[k])), max: a.max.map((v, k) => Math.max(v, c.max[k])) }), { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] });
console.log("차체 셸 전체 범위 (라인 좌표):", overall.min.map((v) => +v.toFixed(2)), overall.max.map((v) => +v.toFixed(2)));

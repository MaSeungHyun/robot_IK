/**
 * 절차적 스태커 크레인(createPlaceholderCrane + defaultCraneRig, 기본 레일·마스트)을 GLB 로 내보낸다.
 * InstancedMesh 가 있으면 일반 메시로 합치고, 구동/포인트 노드 이름과 PBR 값은 유지한다.
 *
 * 사용: npx vite-node scripts/export-stacker-crane.mjs [출력경로]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createPlaceholderCrane } from "@/lib/three/craneModels";
import { defaultCraneRig } from "@/domain/crane/craneRig";
import { CRANE_DEFAULTS as C } from "@/constants/crane";
import { CRANE_NODES } from "@/domain/crane/rigNames";

if (typeof globalThis.FileReader === "undefined") {
  globalThis.FileReader = class FileReader {
    result = null;
    onloadend = null;
    onload = null;
    onerror = null;
    readAsArrayBuffer(blob) {
      Promise.resolve()
        .then(() => (typeof blob.arrayBuffer === "function" ? blob.arrayBuffer() : blob))
        .then((buf) => {
          this.result = buf;
          const ev = { target: this };
          this.onload?.(ev);
          this.onloadend?.(ev);
        })
        .catch((err) => {
          this.onerror?.(err);
          this.onloadend?.({ target: this });
        });
    }
  };
}

const here = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(process.argv[2] ?? path.join(here, "..", "src", "demo", "models", "StackerCrane_current.glb"));

function cloneMaterial(source, name) {
  const material = source.clone();
  material.name = name;
  material.metalness = source.metalness;
  material.roughness = source.roughness;
  if (source.color) material.color.copy(source.color);
  return material;
}

function hexOf(mat) {
  return mat?.color ? `#${mat.color.getHexString()}` : "";
}

function materialNameFor(mat) {
  const hex = hexOf(mat);
  if (hex === C.forkColor) return "craneFork";
  if (hex === C.bodyColor) return "craneBody";
  return "craneFrame";
}

function bakeInstanced(mesh, name, materialName) {
  const matrix = new Matrix4();
  const pieces = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(matrix);
    pieces.push(geometry);
  }
  const merged = mergeGeometries(pieces, false);
  for (const piece of pieces) piece.dispose();
  if (!merged) throw new Error(`Failed to merge instanced mesh: ${name}`);
  const out = new Mesh(merged, cloneMaterial(mesh.material, materialName));
  out.name = name;
  out.castShadow = out.receiveShadow = true;
  return out;
}

function nameMesh(mesh, kind) {
  if (mesh.name) return;
  const h = mesh.geometry?.parameters?.height;
  const d = mesh.geometry?.parameters?.depth;
  if (kind === "craneFork") mesh.name = "Fork";
  else if (kind === "craneBody" && h === 0.1) mesh.name = "Deck";
  else if (kind === "craneBody") mesh.name = "Mast";
  else if (kind === "craneFrame" && d > 5) mesh.name = "Rail";
  else if (kind === "craneFrame") mesh.name = "Base";
}

function prepareForExport(root) {
  const instanced = [];
  root.traverse((child) => {
    if (child instanceof InstancedMesh) instanced.push(child);
  });
  for (const child of instanced) {
    const parent = child.parent;
    if (!parent) continue;
    const index = parent.children.indexOf(child);
    const kind = materialNameFor(child.material);
    const baked = bakeInstanced(child, child.name || kind, kind);
    parent.remove(child);
    parent.children.splice(index, 0, baked);
    baked.parent = parent;
  }

  const unique = new Map();
  root.traverse((child) => {
    if (!(child instanceof Mesh) || !(child.material instanceof MeshStandardMaterial)) return;
    const kind = materialNameFor(child.material);
    if (!unique.has(child.material)) unique.set(child.material, cloneMaterial(child.material, kind));
    child.material = unique.get(child.material);
    nameMesh(child, kind);
  });
  return root;
}

const rig = defaultCraneRig(undefined);
const root = prepareForExport(createPlaceholderCrane(rig));

const exporter = new GLTFExporter();
const data = await exporter.parseAsync(root, { binary: true, onlyVisible: false });
const buffer = Buffer.from(data);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, buffer);

const counts = { meshes: 0, instanced: 0, named: [], materials: new Map() };
root.traverse((child) => {
  if (child instanceof InstancedMesh) counts.instanced += 1;
  else if (child instanceof Mesh) {
    counts.meshes += 1;
    const mat = Array.isArray(child.material) ? child.material[0] : child.material;
    if (mat) {
      counts.materials.set(mat.name || "(unnamed)", {
        color: `#${mat.color.getHexString()}`,
        metalness: mat.metalness,
        roughness: mat.roughness,
      });
    }
  }
  if (child.name) counts.named.push(child.name);
});

console.log(JSON.stringify({
  outPath,
  bytes: buffer.length,
  defaults: {
    railLength: C.railLength,
    mastHeight: C.mastHeight,
    travelRestZ: rig.travelRest.z,
    carriageRestY: rig.carriageRest.y,
    forkStroke: rig.forkStroke,
    pdIn: rig.pdIn,
    pdOut: rig.pdOut,
  },
  requiredNodes: {
    travel: counts.named.includes(CRANE_NODES.travel),
    carriage: counts.named.includes(CRANE_NODES.carriage),
    fork: counts.named.includes(CRANE_NODES.fork),
    railStart: counts.named.includes(CRANE_NODES.railStart),
    railEnd: counts.named.includes(CRANE_NODES.railEnd),
    mastTop: counts.named.includes(CRANE_NODES.mastTop),
    forkPoint: counts.named.includes(CRANE_NODES.forkPoint),
    forkReach: counts.named.includes(CRANE_NODES.forkReach),
    pdIn: counts.named.includes(CRANE_NODES.pdIn),
    pdOut: counts.named.includes(CRANE_NODES.pdOut),
    forkReachNeg: counts.named.includes(CRANE_NODES.forkReachNeg),
  },
  meshes: counts.meshes,
  instancedLeft: counts.instanced,
  namedNodes: counts.named,
  materials: Object.fromEntries(counts.materials),
}, null, 2));

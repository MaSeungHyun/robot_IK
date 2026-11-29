// 데모용 GLB 3종(RobotArm, Rack, StackerCrane)을 절차적으로 만들어 src/demo/models/ 에 쓴다.
//   node scripts/gen-demo-models.mjs
// 노드 이름·축·단위는 docs/stacker-crane-design.md 9.2 규약과 기존 RobotArm.glb 관절 구조(hand00~hand04, RobotArm_point)를 따른다.
// 단위 1 = 1 m, 스케일 1, Y-up. 앱의 실제 모델은 아니고 배치·연결 시험용이다.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// GLTFExporter 는 브라우저의 FileReader 를 쓴다. Node 용 최소 대체.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((result) => { this.result = result; this.onloadend?.(); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then((buf) => { this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(buf).toString("base64")}`; this.onloadend?.(); }); }
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "src/demo/models");

// ---------- 공용 도우미 ----------
const mat = (color, { metalness = 0.4, roughness = 0.5 } = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
const MAT = {
  orange: mat("#e8671a", { metalness: 0.3, roughness: 0.45 }),
  black: mat("#1f2226", { metalness: 0.5, roughness: 0.5 }),
  grey: mat("#9aa1ab", { metalness: 0.7, roughness: 0.4 }),
  darkGrey: mat("#4a515c", { metalness: 0.6, roughness: 0.5 }),
  blue: mat("#1d2f8f", { metalness: 0.3, roughness: 0.55 }),
  beam: mat("#e8861a", { metalness: 0.3, roughness: 0.5 }),
  yellow: mat("#f0b323", { metalness: 0.3, roughness: 0.5 }),
  white: mat("#e8ebef", { metalness: 0.2, roughness: 0.6 }),
};
for (const [key, m] of Object.entries(MAT)) m.name = key;

/** 이름 있는 빈 그룹. */
const group = (name, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); return g; };
/** `*_point` empty (회전 0, 스케일 1). */
const point = (name, x, y, z) => group(name, x, y, z);
/** 중심·크기 기준 박스. */
function box(parent, material, [sx, sy, sz], [cx, cy, cz], name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
  mesh.position.set(cx, cy, cz);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}
/** 월드(부모 프레임) 두 점을 잇는 원통(링크). 부모의 로컬 프레임 안에서 만든다. */
function link(parent, material, a, b, radius, radialSegments = 16) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), dir = to.clone().sub(from);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, dir.length(), radialSegments), material);
  mesh.position.copy(from.clone().add(to).multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(mesh);
  return mesh;
}
const cyl = (parent, material, radius, height, [cx, cy, cz], axis = "y") => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 24), material);
  mesh.position.set(cx, cy, cz);
  if (axis === "x") mesh.rotation.z = Math.PI / 2;
  if (axis === "z") mesh.rotation.x = Math.PI / 2;
  parent.add(mesh);
  return mesh;
};

/** 같은 박스를 여러 위치에 놓은 정적 메시 하나로 병합 (EXT_mesh_gpu_instancing 을 피해 로더 호환성 유지). */
class Batch {
  constructor(size, material, name) { this.size = size; this.material = material; this.name = name; this.parts = []; }
  at(x, y, z) { const g = new THREE.BoxGeometry(...this.size); g.translate(x, y, z); this.parts.push(g); }
  mesh() { const m = new THREE.Mesh(mergeGeometries(this.parts), this.material); m.name = this.name; return m; }
}

async function save(scene, file) {
  scene.updateMatrixWorld(true);
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true });
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, file), Buffer.from(glb));
  let tris = 0, nodes = 0;
  scene.traverse((o) => { nodes++; if (o.isMesh) tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3; });
  const bounds = new THREE.Box3().setFromObject(scene);
  console.log(`${file}: ${(glb.byteLength / 1024).toFixed(0)} KB, 노드 ${nodes}, 삼각형 ${tris}, bounds`, bounds.min.toArray().map((v) => +v.toFixed(2)), bounds.max.toArray().map((v) => +v.toFixed(2)));
}

// ---------- RobotArm ----------
// 기존 RobotArm.glb 와 같은 계층/관절 규약:
//   hand00 (베이스 요, 로컬 Y) > hand01 (어깨, 로컬 X) > hand02 (팔꿈치, X) > hand03 (전완 롤, Y) > hand04 (손목 피치, X) > RobotArm_point (흡착 툴 끝)
// 세 피치 축(hand01·02·04)은 평행하고 hand00 축에 수직이어야 한다 (domain/robot/ik/analyticIK.ts).
// 저장 자세: 요 0 (팔은 -Z 쪽), 피치는 ROBOT_HOME_DEGREES (hand01 -60, hand02 -120, hand04 -90). 앱이 hand00 -90 을 적용해 +X 로 돌린다.
// 링크 형상은 "원하는 자세의 평면 좌표(forward, up)"로 적고, 노드 로컬 위치는 거기서 역산한다.
async function buildRobotArm() {
  const HOME = { hand01: -60, hand02: -120, hand03: 0, hand04: -90 };
  const rotX = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(deg));
  // 원하는 월드 위치 (forward = -Z, up = +Y). 도달 약 2.9m 급 6축 로봇.
  const P = {
    shoulder: [0, 0.95], // hand01
    elbow: [1.25, 1.75], // hand02
    roll: [2.05, 1.45], // hand03 (전완 중간)
    wrist: [2.6, 1.25], // hand04
    tip: [2.6, 0.62], // RobotArm_point (손목에서 아래로 흡착 툴)
  };
  const w3 = ([f, u]) => new THREE.Vector3(0, u, -f);

  const scene = new THREE.Scene();
  scene.name = "Scene";
  const rootNode = group("robotarm");
  scene.add(rootNode);

  // 정적 베이스
  const base = group("base");
  cyl(base, MAT.black, 0.42, 0.18, [0, 0.09, 0]);
  cyl(base, MAT.orange, 0.36, 0.3, [0, 0.33, 0]);
  rootNode.add(base);

  // 월드 위치 -> 부모 로컬 위치 변환용: 각 관절의 월드 회전을 누적한다.
  const hand00 = group("hand00");
  rootNode.add(hand00);
  // 턴테이블(요 회전부) + 어깨 하우징
  cyl(hand00, MAT.orange, 0.34, 0.5, [0, 0.55, 0]);
  box(hand00, MAT.orange, [0.55, 0.55, 0.5], [0, 0.9, 0.05]);

  const chain = [
    { name: "hand01", at: P.shoulder, pitch: HOME.hand01 },
    { name: "hand02", at: P.elbow, pitch: HOME.hand02 },
    { name: "hand03", at: P.roll, pitch: HOME.hand03 },
    { name: "hand04", at: P.wrist, pitch: HOME.hand04 },
  ];
  let parent = hand00;
  let parentWorldPos = new THREE.Vector3(0, 0, 0);
  let parentWorldQuat = new THREE.Quaternion();
  const nodes = {};
  for (const joint of chain) {
    const node = group(joint.name);
    const worldPos = w3(joint.at);
    node.position.copy(worldPos.clone().sub(parentWorldPos).applyQuaternion(parentWorldQuat.clone().invert()));
    node.quaternion.copy(rotX(joint.pitch));
    parent.add(node);
    nodes[joint.name] = node;
    parentWorldQuat = parentWorldQuat.clone().multiply(node.quaternion);
    parentWorldPos = worldPos;
    parent = node;
  }
  // 팁 empty (hand04 로컬)
  const tipWorld = w3(P.tip);
  const hand04Quat = parentWorldQuat; // hand04 월드 회전
  const tip = point("RobotArm_point", ...tipWorld.clone().sub(parentWorldPos).applyQuaternion(hand04Quat.clone().invert()).toArray());
  nodes.hand04.add(tip);

  // 메시: 월드 좌표로 만든 뒤 소유 노드의 로컬 프레임으로 옮긴다 (스키닝 없이 노드에 붙임).
  const attach = (node, material, build) => {
    const holder = new THREE.Group();
    build(holder, material);
    node.updateWorldMatrix(true, false);
    const inv = node.matrixWorld.clone().invert();
    for (const child of [...holder.children]) {
      child.applyMatrix4(inv);
      node.add(child);
    }
  };
  // 어깨 관절 + 상완 (hand01 소유)
  const [sh, el, ro, wr] = [P.shoulder, P.elbow, P.roll, P.wrist].map(w3);
  const sphereAt = (holder, material, v, r) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), material); m.position.copy(v); holder.add(m); };
  attach(nodes.hand01, MAT.orange, (h, m) => {
    cyl(h, m, 0.3, 0.5, [0, 0, 0], "x").position.copy(sh);
    link(h, m, sh.toArray(), el.toArray(), 0.2);
    link(h, MAT.black, sh.clone().lerp(el, 0.12).toArray(), sh.clone().lerp(el, 0.3).toArray(), 0.215);
  });
  // 팔꿈치 + 전완 앞부분 (hand02 소유)
  attach(nodes.hand02, MAT.orange, (h, m) => {
    cyl(h, m, 0.24, 0.46, [0, 0, 0], "x").position.copy(el);
    link(h, m, el.toArray(), ro.toArray(), 0.16);
  });
  // 전완 롤부 (hand03 소유)
  attach(nodes.hand03, MAT.orange, (h, m) => {
    link(h, m, ro.toArray(), wr.toArray(), 0.13);
    sphereAt(h, MAT.black, ro, 0.15);
  });
  // 손목 + 흡착 툴 (hand04 소유)
  attach(nodes.hand04, MAT.black, (h, m) => {
    cyl(h, m, 0.14, 0.3, [0, 0, 0], "x").position.copy(wr);
    const flange = wr.clone().add(new THREE.Vector3(0, -0.1, 0));
    link(h, MAT.grey, flange.toArray(), tipWorld.clone().add(new THREE.Vector3(0, 0.12, 0)).toArray(), 0.05);
    cyl(h, MAT.darkGrey, 0.13, 0.04, [0, 0, 0]).position.copy(tipWorld.clone().add(new THREE.Vector3(0, 0.1, 0)));
    cyl(h, mat("#d94a2b"), 0.17, 0.06, [0, 0, 0]).position.copy(tipWorld.clone().add(new THREE.Vector3(0, 0.03, 0)));
  });

  await save(scene, "RobotArm.glb");
}

// ---------- Rack (AS/RS, 한 줄 모듈) ----------
// Rack_AS 규약: 원점 = 블록 바닥 중심, bay = +Z, 단 = +Y, 적재면 = +X. 슬롯 empty = 팔레트 밑면 중심.
// 팔레트 1.24(X) x 1.29(Z) x 0.10 (pallet.glb). 1-deep 이라 랙 깊이는 팔레트 + 여유.
async function buildRack() {
  const BAYS = 4, LEVELS = 7;
  const BAY_PITCH = 1.7; // Z: 팔레트 1.29 + 양옆 여유
  const LEVEL_PITCH = 1.4; // Y
  const FIRST_Y = 0.3; // 1단 빔 윗면 높이 (= 팔레트 밑면)
  const DEPTH = 1.3; // X: 랙 전체 깊이 (프레임 바깥쪽)
  const COL = 0.12, BEAM_H = 0.14, BEAM_W = 0.07;
  const TOP = FIRST_Y + (LEVELS - 1) * LEVEL_PITCH + 1.3; // 맨 윗단 위 여유까지 ≈ 10m
  const length = BAYS * BAY_PITCH;
  const z0 = -length / 2;

  const scene = new THREE.Scene();
  scene.name = "Scene";
  const rootNode = group("Rack_AS");
  scene.add(rootNode);
  const frame = group("Rack_Frame");
  rootNode.add(frame);

  // 기둥: bay 경계마다 앞/뒤 2개 (병합 메시 1개).
  const columns = new Batch([COL, TOP, COL], MAT.blue, "Columns");
  for (let b = 0; b <= BAYS; b++)
    for (const x of [-DEPTH / 2 + COL / 2, DEPTH / 2 - COL / 2]) columns.at(x, TOP / 2, z0 + b * BAY_PITCH);
  frame.add(columns.mesh());
  // 스테이스 (뒤쪽 면 가로·대각 보강) — 단순 사선 몇 개.
  const braceMat = MAT.blue;
  for (let b = 0; b < BAYS; b++) {
    for (const x of [-DEPTH / 2 + COL / 2, DEPTH / 2 - COL / 2]) {
      // 사선(지그재그) 4구간
      const segs = 4;
      for (let s = 0; s < segs; s++) {
        const y0 = 0.4 + (s * (TOP - 1.0)) / segs, y1 = 0.4 + ((s + 1) * (TOP - 1.0)) / segs;
        const flip = s % 2 === 0;
        link(frame, braceMat, [x, y0, flip ? z0 + b * BAY_PITCH : z0 + (b + 1) * BAY_PITCH], [x, y1, flip ? z0 + (b + 1) * BAY_PITCH : z0 + b * BAY_PITCH], 0.025, 8);
      }
    }
  }
  // 단마다 빔 (앞/뒤 가로 빔 = Z 방향) + 팔레트 받침 레일 (X 방향 2줄 / bay).
  const beams = new Batch([BEAM_W, BEAM_H, length], MAT.beam, "Beams");
  const rails = new Batch([DEPTH - 2 * COL, 0.05, 0.08], MAT.yellow, "PalletSupports");
  for (let l = 0; l < LEVELS; l++) {
    const yTop = FIRST_Y + l * LEVEL_PITCH;
    for (const x of [-DEPTH / 2 + COL + BEAM_W / 2, DEPTH / 2 - COL - BEAM_W / 2]) beams.at(x, yTop - BEAM_H / 2, 0);
    for (let b = 0; b < BAYS; b++) {
      const zc = z0 + (b + 0.5) * BAY_PITCH;
      for (const dz of [-0.45, 0.45]) rails.at(0, yTop + 0.025, zc + dz);
    }
  }
  frame.add(beams.mesh(), rails.mesh());
  // 상단 연결 빔
  box(frame, MAT.blue, [DEPTH, 0.12, 0.12], [0, TOP - 0.06, z0]).name = "TopTie_Start";
  box(frame, MAT.blue, [DEPTH, 0.12, 0.12], [0, TOP - 0.06, z0 + length]).name = "TopTie_End";

  // 슬롯 empty: 팔레트 밑면 중심 (받침 레일 윗면 + 0.05)
  const two = (n) => String(n).padStart(2, "0");
  const slots = group("Rack_Slots");
  rootNode.add(slots);
  for (let b = 1; b <= BAYS; b++)
    for (let l = 1; l <= LEVELS; l++)
      slots.add(point(`Rack_B${two(b)}_L${two(l)}_point`, 0, FIRST_Y + 0.05 + (l - 1) * LEVEL_PITCH, z0 + (b - 0.5) * BAY_PITCH));
  rootNode.add(point("Rack_Face_point", DEPTH / 2, 0, 0));
  rootNode.add(point("Rack_Module_Start_point", 0, 0, z0));
  rootNode.add(point("Rack_Module_End_point", 0, 0, z0 + length));

  // 바닥 앵커 플레이트
  const plates = new Batch([0.3, 0.02, 0.3], MAT.darkGrey, "BasePlates");
  for (let b = 0; b <= BAYS; b++) for (const x of [-DEPTH / 2 + COL / 2, DEPTH / 2 - COL / 2]) plates.at(x, 0.01, z0 + b * BAY_PITCH);
  frame.add(plates.mesh());

  console.log(`Rack: ${BAYS}bay x ${LEVELS}단, 길이 ${length}m, 높이 ${TOP.toFixed(2)}m, 슬롯 ${BAYS * LEVELS}`);
  await save(scene, "Rack.glb");
}

// ---------- StackerCrane ----------
// StackerCrane 규약: 원점 = 통로 중심선 x=0 · 레일 중간 z=0 · 바닥 y=0. 주행 = +Z, 승강 = +Y, 포크 = ±X.
// 구동 그룹(Crane_Travel / Crane_Carriage / Crane_Fork / Crane_Fork_Mid1)은 회전 0 · 스케일 1, 시뮬이 position 만 바꾼다.
// Rack.glb(위)의 10m 급 랙 사이 통로에서 쓰도록 높이 ≈ 9.6m.
async function buildCrane() {
  const RAIL_HALF = 8; // 레일 +-8 m (통로 길이 16)
  const MAST_H = 9.6; // 마스트 높이
  const MAST_SPACING = 1.3; // 두 기둥 사이 (Z)
  const CAR_REST_Y = 0.15; // 캐리지 피벗(데크 윗면) 최저
  const CAR_TOP_Y = 9.0; // 캐리지 피벗 상한 (Rack 최상단 슬롯 팔레트 밑면 8.75 + 여유)
  const FORK_STROKE = 1.4;
  const FORK_TOP_Y = 0.05; // 데크 윗면에서 팔레트 밑면까지
  const PD_HEIGHT = 1.0406; // P&D 컨베이어 롤러 윗면 = 앱의 ROLLER_DECK (constants/cycle.ts, AMR 롤러탑과 같은 높이)

  const scene = new THREE.Scene();
  scene.name = "Scene";
  const rootNode = group("StackerCrane");
  scene.add(rootNode);

  // 포인트
  rootNode.add(point("Crane_Rail_Start_point", 0, 0, -RAIL_HALF));
  rootNode.add(point("Crane_Rail_End_point", 0, 0, RAIL_HALF));
  rootNode.add(point("Crane_PD_In_point", 1.25, PD_HEIGHT, -RAIL_HALF));
  rootNode.add(point("Crane_PD_Out_point", 1.25, PD_HEIGHT, RAIL_HALF));

  // 정적: 바닥 레일 2줄 + 상부 가이드 레일 + 끝 스토퍼
  for (const x of [-0.6, 0.6]) box(rootNode, MAT.darkGrey, [0.12, 0.12, RAIL_HALF * 2 + 1.0], [x, 0.06, 0]).name = "FloorRail";
  box(rootNode, MAT.darkGrey, [0.12, 0.12, RAIL_HALF * 2 + 1.0], [0, MAST_H + 0.4, 0]).name = "TopGuideRail";
  for (const z of [-RAIL_HALF - 0.55, RAIL_HALF + 0.55]) box(rootNode, MAT.yellow, [1.6, 0.4, 0.2], [0, 0.2, z]).name = "EndStop";

  // 주행 그룹 (피벗 = 마스트 바닥 중심, rest 는 레일 시작 끝)
  const travel = group("Crane_Travel", 0, 0, -RAIL_HALF);
  rootNode.add(travel);
  // 주행 베이스 + 바퀴
  box(travel, MAT.orange, [1.2, 0.25, 2.2], [0, 0.25, 0]);
  for (const x of [-0.6, 0.6]) for (const z of [-0.8, 0.8]) cyl(travel, MAT.black, 0.18, 0.12, [x, 0.18, z], "x");
  // 마스트 2기둥 + 가로 보강 + 사다리형 격자
  for (const z of [-MAST_SPACING / 2, MAST_SPACING / 2]) box(travel, MAT.orange, [0.3, MAST_H, 0.3], [0, MAST_H / 2 + 0.12, z]);
  const rungs = 22;
  for (let r = 0; r < rungs; r++) {
    const y0 = 0.6 + (r * (MAST_H - 1)) / rungs;
    box(travel, MAT.orange, [0.12, 0.1, MAST_SPACING], [0, y0, 0]);
    const y1 = 0.6 + ((r + 1) * (MAST_H - 1)) / rungs;
    link(travel, MAT.orange, [0, y0, r % 2 ? -MAST_SPACING / 2 : MAST_SPACING / 2], [0, y1, r % 2 ? MAST_SPACING / 2 : -MAST_SPACING / 2], 0.03, 8);
  }
  box(travel, MAT.orange, [0.4, 0.3, MAST_SPACING + 0.4], [0, MAST_H + 0.25, 0]).name = "MastHead";
  // 운전석 / 제어함 (하부)
  box(travel, MAT.white, [0.5, 0.9, 0.6], [-0.1, 0.8, 1.35]).name = "ControlBox";
  travel.add(point("Crane_Mast_Top_point", 0, CAR_TOP_Y, 0));

  // 캐리지 (피벗 = 포크 데크 윗면 중심, rest = 최저)
  const carriage = group("Crane_Carriage", 0, CAR_REST_Y, 0);
  travel.add(carriage);
  box(carriage, MAT.yellow, [0.9, 0.12, MAST_SPACING + 0.35], [0, -0.06, 0]).name = "Deck";
  // 마스트를 감싸는 가이드 프레임 (캐리지가 마스트를 따라 올라가는 것처럼)
  for (const z of [-MAST_SPACING / 2 - 0.12, MAST_SPACING / 2 + 0.12]) box(carriage, MAT.yellow, [0.55, 1.1, 0.12], [0, 0.45, z]);
  box(carriage, MAT.yellow, [0.55, 0.08, MAST_SPACING + 0.36], [0, 1.0, 0]);
  carriage.add(point("Crane_Fork_point", 0, FORK_TOP_Y, 0));
  carriage.add(point("Crane_Fork_Reach_point", FORK_STROKE, FORK_TOP_Y, 0));
  carriage.add(point("Crane_Fork_Reach_Neg_point", -FORK_STROKE, FORK_TOP_Y, 0));

  // 포크: 2단 텔레스코픽 (Mid1 = 스트로크 1/2, Fork = 최상단 풀 스트로크). 둘 다 두 갈래.
  const mid = group("Crane_Fork_Mid1", 0, 0, 0);
  carriage.add(mid);
  const fork = group("Crane_Fork", 0, 0, 0);
  carriage.add(fork);
  for (const z of [-0.3, 0.3]) {
    box(mid, MAT.grey, [1.0, 0.04, 0.2], [0, 0.02, z]);
    box(fork, MAT.white, [1.25, 0.04, 0.14], [0, FORK_TOP_Y - 0.02 + 0.0, z]);
  }
  // 갈래 끝 모서리 보정은 생략 (데모)

  await save(scene, "StackerCrane.glb");
}


// ---------- 차량 프레임 (차 바닥 프레임, 도어 없음) ----------
// CarFrame: 원점 = 차 중심 바닥, 앞 = +Z, 폭 = X. 완성차가 아니라 바닥 플로어·사이드 실·사이드 레일·배터리 팩과 도어 힌지 기둥만 있다.
// 도어는 ioniq.glb 에서 떼어낸 IoniqDoor_*.glb (scripts/extract-ioniq-doors.mjs) 이고, 장착 위치는 choreography.ts 의 DOORS 와 같은 값이다.
async function buildCarFrame() {
  const steel = mat("#8d97a4", { metalness: 0.7, roughness: 0.45 });
  const dark = mat("#2b3037", { metalness: 0.6, roughness: 0.5 });
  const post = mat("#c9ced6", { metalness: 0.6, roughness: 0.4 });
  const scene = new THREE.Scene();
  scene.name = "Scene";
  const frame = group("CarFrame");
  scene.add(frame);
  box(frame, steel, [1.5, 0.05, 3.9], [0, 0.3, 0], "FloorPan");
  box(frame, dark, [1.2, 0.14, 2.4], [0, 0.2, -0.1], "BatteryPack");
  for (const x of [-0.4, 0.4]) box(frame, steel, [0.1, 0.12, 4.4], [x, 0.27, 0], "SideRail");
  for (const x of [-0.72, 0.72]) box(frame, steel, [0.16, 0.14, 2.8], [x, 0.35, -0.3], "Sill");
  for (const z of [-1.9, -0.9, 0.1, 1.1, 1.9]) box(frame, steel, [1.6, 0.1, 0.12], [0, 0.3, z], "CrossMember");
  for (const z of [-1.85, 1.85]) box(frame, dark, [1.4, 0.14, 0.5], [0, 0.32, z], "Subframe");
  // 도어 힌지 기둥: A(앞문 힌지) · B(뒷문 힌지) · C(뒷문 래치쪽)
  for (const x of [-0.74, 0.74]) for (const z of [0.95, -0.255, -1.51]) box(frame, post, [0.1, 0.82, 0.1], [x, 0.71, z], "HingePost");
  await save(scene, "CarFrame.glb");
}

await buildRobotArm();
await buildCarFrame();
await buildRack();
await buildCrane();

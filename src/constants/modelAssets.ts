/**
 * Single source of every GLB URL. No component imports "@/assets/models/*.glb" directly.
 *
 * VITE_USE_OPTIMIZED_MODELS (.env, default true):
 *   true  -> src/assets/models          (optimized: dedup/prune/weld, WebP textures, RobotArm 1024 without specular/anisotropy/IOR)
 *   false -> src/assets/models_original (authored originals, byte-identical backup)
 * Switching needs a dev-server restart / rebuild (the folder alias is resolved in vite.config.ts). Node scripts always read models_original.
 */
const USE_OPTIMIZED_MODELS = import.meta.env.VITE_USE_OPTIMIZED_MODELS !== "false";
export { USE_OPTIMIZED_MODELS };

// "@models" is aliased in vite.config.ts to the folder the flag selects, so only that set is emitted.
const files = import.meta.glob<string>("@models/*.glb", { query: "?url", import: "default", eager: true });

/** File names are matched case-insensitively (e.g. "Rack.glb" -> rack.glb). */
function modelUrl(fileName: string): string {
  const key = Object.keys(files).find((path) => path.split("/").pop()!.toLowerCase() === fileName.toLowerCase());
  if (!key) throw new Error(`모델 파일을 찾을 수 없습니다: ${fileName}`);
  return files[key];
}

export const amrUrl = modelUrl("AMR.glb");
export const boxUrl = modelUrl("box.glb");
export const forkliftUrl = modelUrl("Forklift.glb");
export const palletUrl = modelUrl("pallet.glb");
export const rackUrl = modelUrl("Rack.glb");
export const railUrl = modelUrl("rail.glb");
/** rail_c.glb: S lane shift built from two 90° corners; turn segments reuse its first corner. */
export const railCUrl = modelUrl("rail_c.glb");
// 데모 모델 (src/demo/models, scripts/gen-demo-models.mjs 로 생성): 크레인·AS/RS 랙은 정식 모델이 없을 때 이것을 쓰고, 로봇암은 robotModel "demo" 인 로봇만 쓴다.
const demoFiles = import.meta.glob<string>("/src/demo/models/*.glb", { query: "?url", import: "default", eager: true });
const demoUrl = (fileName: string): string | undefined => demoFiles[`/src/demo/models/${fileName}`];
export const robotArmUrl = modelUrl("RobotArm.glb");
/** 데모 로봇암 (설정 robotModel "demo"); 기존 RobotArm.glb 는 그대로 두고 장비별로 고른다. */
export const demoRobotArmUrl: string | undefined = demoUrl("RobotArm.glb");
/** 자동차 조립 연출 데모: 차 바닥 프레임(CarFrame.glb)과 ioniq.glb 에서 떼어낸 도어 4짝 (scripts/extract-ioniq-doors.mjs). 사용자 GLB 로 교체 가능. */
export const demoCarFrameUrl: string | undefined = demoUrl("CarFrame.glb");
export const demoDoorUrls: Record<"FL" | "FR" | "RL" | "RR", string | undefined> = {
  FL: demoUrl("IoniqDoor_FL.glb"), FR: demoUrl("IoniqDoor_FR.glb"), RL: demoUrl("IoniqDoor_RL.glb"), RR: demoUrl("IoniqDoor_RR.glb"),
};
export const scanTunnelUrl = modelUrl("ScanTunnel.glb");
// Robot pedestals: optimized set only; resolved optionally so models_original builds still work.
const pedestalFiles = import.meta.glob<string>(["/src/assets/models/robot_base.glb", "/src/assets/models/robot_arm_place.glb"], { query: "?url", import: "default", eager: true });
/** Pedestal GLB per RobotPedestalKind (undefined when the file is missing). */
export const robotPedestalUrls: Record<"base" | "place", string | undefined> = {
  base: pedestalFiles["/src/assets/models/robot_base.glb"],
  place: pedestalFiles["/src/assets/models/robot_arm_place.glb"],
};
// Pallet distribution rail + transfer lift: optimized set only, resolved optionally like the pedestals.
const railTransferFiles = import.meta.glob<string>(["/src/assets/models/rail_condition.glb", "/src/assets/models/Transfer_Forklift.glb"], { query: "?url", import: "default", eager: true });
/** rail_condition.glb (팔레트 분배 레일); undefined when missing (the rail then renders as a plain box). */
export const railConditionUrl: string | undefined = railTransferFiles["/src/assets/models/rail_condition.glb"];
/** Transfer_Forklift.glb (레일 끝 팔레트 승강기); undefined when missing. */
export const transferForkliftUrl: string | undefined = railTransferFiles["/src/assets/models/Transfer_Forklift.glb"];
// 스태커 크레인 · AS/RS 랙 · 크레인 컨베이어: 모델이 아직 없다 (선택 자산). 파일이 없으면 undefined → 절차적 플레이스홀더로 표시.
// 규약(노드 이름·축·단위): docs/stacker-crane-design.md 9.2. 파일을 넣고 scripts/gen-model-points.mjs 를 다시 실행한다.
const craneFiles = import.meta.glob<string>(["/src/assets/models/StackerCrane.glb", "/src/assets/models/Rack_AS.glb", "/src/assets/models/CraneConveyor.glb"], { query: "?url", import: "default", eager: true });
/** StackerCrane.glb; undefined when missing (placeholder crane). */
export const craneUrl: string | undefined = craneFiles["/src/assets/models/StackerCrane.glb"] ?? demoUrl("StackerCrane.glb");
/** Rack_AS.glb (AS/RS rack); undefined when missing (placeholder rack from settings). */
export const asrsRackUrl: string | undefined = craneFiles["/src/assets/models/Rack_AS.glb"] ?? demoUrl("Rack.glb");
/** CraneConveyor.glb (crane infeed/outfeed belt); undefined when missing (rail_in_out.glb belt). */
export const craneConveyorUrl: string | undefined = craneFiles["/src/assets/models/CraneConveyor.glb"];

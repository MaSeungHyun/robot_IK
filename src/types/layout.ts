import type { ConveyorPathId } from "@/domain/conveyor/conveyorPaths";
import type { EquipmentMetadata } from "@/types/equipment";

/** "rail" = rail_condition.glb (팔레트 분배 레일), "transfer" = Transfer_Forklift.glb (레일 끝 팔레트 승강기). */
/** "crane" = 스태커 크레인 (AS/RS 통로를 주행하며 팔레트를 입·출고, docs/stacker-crane-design.md). */
export type EquipmentKind="robot"|"pallet"|"conveyor"|"amr"|"dock"|"scanner"|"floor"|"rack"|"door"|"rail"|"transfer"|"crane";
export type EquipmentPose={x:number;z:number;yaw:number};
/** 배열 오프셋 벡터 (로컬 X=폭, Y=높이, Z=길이). */
export type ArrayOffsetVec={x:number;y:number;z:number};
/** 배열 오프셋 사용 여부 + 로컬 XYZ. */
export type ArrayOffsetState = { on: boolean; x: number; y: number; z: number };
/** 멤버가 가리키는 배열 모디파이어 참조. 파라미터는 원본의 modifiers 에만 둔다. */
export type ArrayGroupRef = { id: string; index: number };
/** Blender 스타일 Array 모디파이어. 원본 EquipmentSettings.modifiers 가 단일 소스이다. */
export type ArrayModifier = {
  id: string;
  type: "array";
  enabled?: boolean;
  count: number;
  relative: ArrayOffsetState;
  constant: ArrayOffsetState;
  incrementLabel?: boolean;
  skipped?: number[];
  origin?: EquipmentPose & { y?: number };
  overrides?: Record<number, Partial<EquipmentSettings>>;
  /** enabled=false 일 때 숨긴 복사본. 다시 켜면 같은 id/설정으로 복구한다. */
  cachedMembers?: ArrayMemberCache[];
  cachedLinks?: ArrayCachedLink[];
};
export type ArrayMemberCache = {
  index: number;
  object: SceneEquipment;
  settings: EquipmentSettings;
  riders?: { object: SceneEquipment; settings: EquipmentSettings }[];
};
export type ArrayCachedLink = { id: string; type: string; from: string; to: string };
export type EquipmentModifier = ArrayModifier;
/** 구 저장본: 모든 멤버에 파라미터가 복제되어 있다. 로드 시 modifiers + ArrayGroupRef 로 옮긴다. */
export type RackArrayGroup = {
  id: string;
  index: number;
  count: number;
  gap?: number;
  axis?: "x" | "z";
  incrementLabel?: boolean;
  skipped?: number[];
  origin?: EquipmentPose & { y?: number };
  relativeOffset?: boolean;
  relative?: ArrayOffsetVec;
  constantOffset?: boolean;
  constant?: ArrayOffsetVec;
};
export type FactoryLayout=Record<Exclude<EquipmentKind,"scanner"|"floor"|"rack"|"door"|"rail"|"transfer"|"crane">,EquipmentPose>;
/** Floor/wall room: integer grid cells, centered on the object pose; wallHeight 0 = floor only. */
export type FloorSize={width:number;depth:number;wallHeight:number;/** false: no generated roof (e.g. the template draws its own glb roof). */roof?:boolean;/** true: the template's glb shell (factory.glb "Enviroment") draws the walls and floor; the room keeps only an invisible floor-click plane. */glbShell?:boolean};
export type ConveyorTurn="straight"|"left"|"right";
export type SceneEquipment=EquipmentPose&{id:string;kind:EquipmentKind;name:string;metadata?:EquipmentMetadata;conveyorTurn?:ConveyorTurn;/** Spline conveyor: whole glb rail + extracted belt centreline (see domain/conveyor/conveyorPaths). */conveyorPath?:ConveyorPathId;/** Straight belt length in metres (default CONVEYOR_LAYOUT.length). */conveyorLength?:number;floor?:FloorSize;/** Mount height in metres (e.g. a robot on a GLB pedestal; default 0 = floor). */elevation?:number};
/** Inspection grade of a box (unscanned boxes count as normal) and of the pallet that collects it. */
export type CargoGrade="normal"|"defect";
/** Which boxes a robot picks; "all" keeps the original behaviour. */
export type PickFilter="all"|CargoGrade;
/** Pallet grades a dock receives; "any" keeps the original behaviour. */
export type RackStorageMode="pallet"|"boxes"|"both";
/** One rack slot's initial contents: an empty pallet (boxes 0), a loaded pallet, or loose boxes on the shelf (pallet false). */
export type RackSlotContent={slot:number;pallet:boolean;boxes:number};
export type StopRole = "unload"|"service"|"ship"|"stage"|"rackDrop";
export type DockAcceptGrade="any"|CargoGrade;
export type EquipmentSettings={outboundRatio?:number;speed:number;reach:number;capacity:number;
  /** Conveyor inlet: seconds between boxes (real time once `beltSpeed` is set; legacy = scaled by `speed`). */
  spawnInterval:number;enabled:boolean;defectRate?:number;
  /** Conveyor only: belt velocity in m/s (absent = legacy `speed` multiplier). */
  beltSpeed?:number;
  /** AMR only: max travel speed in m/s (absent = legacy `speed` multiplier). */
  amrSpeed?:number;
  /** Robot only; default "all". */
  pickFilter?:PickFilter;
  /** Palletizer: also picks boxes with no scanner result (no-scanner layouts), ignoring pickFilter / pallet grade for them. Absent = off. */
  pickUnscanned?:boolean;
  /** Pallet only; default "normal". */
  grade?:CargoGrade;
  /** Dock and rack; default "any". */
  acceptGrade?:DockAcceptGrade;
  /** Door only: opening width/height in m and whether it is open (persisted = initial state). */
  doorWidth?:number;doorHeight?:number;doorOpen?:boolean;
  /** AMR role: "forklift" = rack-unloading forklift (ForkliftController; legacy "rack" means the same); default pallet AMR.
   * Pallet cycle (domain/cycle): "shuttle" = AMR carrying a pallet on its deck (robot loads it in place), "agv" = Rack_m lifting AGV,
   * "ship" = roller AMR parked in front of an outbound conveyor (a forklift sets a pallet on it; it pushes the pallet onto the belt). */
  amrRole?:"pallet"|"forklift"|"rack"|"shuttle"|"agv"|"ship";
  /** AMR (not forklift / AGV) cargo type: "pallet" (default) = served by pallet-inbound conveyors, carries pallets;
   * "box" = box AMR, served only by box conveyors (carries loose boxes). */
  amrCargo?:"pallet"|"box";
  /** Box AMR unloading: "self" (default) = rolls its boxes straight onto the scanner line start; "robot" = a scan-start robot picks them. */
  boxUnload?:"self"|"robot";
  /** Forklift only, pallet cycle: "service" = swaps pallets on shuttle AMRs (full → Rack_m, empty → AMR), "rack" = Rack_m → Rack and Rack → 출하,
   * "carrier" = holds a pallet on its forks at the pallet in front of it (the robot loads it there) and carries it to an unload dock robot. */
  /** See constants/forkliftTask.ts; "service" / "carrier" are legacy values migrated at load. */
  forkliftTask?:"mobileRack"|"rack"|"palletSwap"|"unload"|"service"|"carrier";
  /** Forklift job split ("emptyReturn" = only lifts emptied pallets off AMRs onto the empty-pallet stack).
   * Service forklift: job split when several forklifts share a cell. "auto" (default) = any job; "unload" = only full
   * pallets AMR → Rack_m; "supply" = only empty pallets (source → AMR, and empty pallets off inbound AMRs → source). */
  forkliftRole?:"auto"|"unload"|"supply"|"emptyReturn";
  /** Pallet-swap forklift: backup of this forklift id (e.g. "amr-96"). Works that forklift's cell / linked AMRs only, and only
   * while it and the other owners are all busy; never an owner itself. */
  forkliftBackupFor?:string;
  /** Pallet / shuttle AMR whose deck pallet is emptied at an unload dock: what happens to the emptied pallet. "forklift" (default) =
   * a forklift lifts it off the AMR and stacks it on the empty-pallet source, then the AMR goes empty for the next pallet; "return" = it rolls off to the
   * return line at the AMR's home; "forklift" = the cell's service forklift lifts it off the AMR at the unload dock and stacks it
   * on the empty-pallet source (palletSource dock), then the AMR goes back for the next loaded pallet. */
  emptyPallet?:"forklift"|"return"; // "return" = legacy, treated as "forklift"
  /** Shuttle AMR only: "mounted" (default) = starts with the pallet on its deck; "forklift" = starts empty and a service
   *  forklift places a pallet from the empty-pallet source (works without a mounted pallet object's position). */
  initialPallet?:"mounted"|"forklift";
  /** Dock (palletSource) only: pallets the empty-pallet stack holds (default 8, see constants/emptyPallet). */
  stackCapacity?:number;
  /** Conveyor only: an AMR may unload its deck boxes itself onto this belt when it leads to a scanner (default on). */
  selfUnload?:boolean;
  /** Conveyor only: seconds between boxes in that self-unload (default 1.6). */
  deckFeedInterval?:number;
  /** Rack only: "mobile" = Rack_m (2 levels, carried by an AGV); default fixed Rack.glb. */
  rackType?:"fixed"|"mobile"|"asrs";
  /** AS/RS 랙 전용 (constants/asrsRack.ts): bay 수(Z 방향), 단 수(Y 방향), 깊이(1 = 1-deep, 2 = 2-deep). */
  asrsBays?:number;asrsLevels?:number;asrsDepth?:1|2;
  /** AS/RS 랙 전용: 상단 옆면 라인 라벨 (예: "A"). showLineSign 이 켜져 있을 때만 간판에 표시한다. */
  lineLabel?:string;
  /** AS/RS 랙 전용: 상단 양쪽 라인 표시 간판. 기본 false. 구 저장본은 lineLabel 이 있으면 true 로 본다. */
  showLineSign?:boolean;
  /** 원본에 부여된 모디파이어 (배열 등). 멤버에는 두지 않는다. */
  modifiers?: EquipmentModifier[];
  /** 배열 멤버의 참조({ id, index }). 구 저장본은 RackArrayGroup(파라미터 포함)일 수 있으며 로드 시 옮긴다. */
  arrayGroup?: ArrayGroupRef | RackArrayGroup;
  /** 크레인 전용: 주행 속도·가속 (m/s, m/s²), 승강 속도·가속, 포크 속도·가속, 집기/놓기 정착 시간(s). 비어 있으면 CRANE_DEFAULTS. */
  craneTravelSpeed?:number;craneTravelAccel?:number;craneLiftSpeed?:number;craneLiftAccel?:number;craneForkSpeed?:number;craneForkAccel?:number;craneDwellSeconds?:number;
  /** 크레인 전용: "single" = 입고 또는 출고 1건씩, "dual" = 입고 직후 곧바로 출고 (복귀 생략). 기본 dual. */
  craneCycleMode?:"single"|"dual";
  /** 크레인 전용: 통로 하나에 마주 보는 랙 줄 수 (1 또는 2, 기본 2 — 미확정). */
  craneRackLines?:1|2;
  /** 크레인 전용: 모델 노드가 없을 때 쓰는 레일 길이(m)와 마스트 높이(m) (GLB 가 있으면 GLB 값이 우선). */
  craneRailLength?:number;craneMastHeight?:number;
  /** Fixed rack only: what its slots receive. "pallet" (default): a loaded pallet is put in by a forklift / AMR; "boxes": loose boxes only (on the shelf or onto a pallet already in the slot), no pallet-in; "both". */
  rackStorage?:RackStorageMode;
  /** Fixed rack only: "off" = 적재 사용 안 함 (no forklift / AMR stores into it; stored pallets can still be retrieved). Default "on". */
  rackStore?:"on"|"off";
  /** Fixed rack only: slot contents at simulation start (index into the rack's slots, domain/rack/rackLayout.ts slotsOf); boxes use the pallet stacking layout. */
  rackContents?:RackSlotContent[];
  /** Pallet only: id of the AMR it is mounted on (editor snap; the pallet rides on that shuttle AMR). */
  mountedOn?:string;
  /** Inbound conveyor unit: "box" (default, boxes are palletized onto the AMR pallet) or "pallet" (loaded pallets roll onto a roller-top AMR). */
  inboundUnit?:"box"|"pallet";
  /** Boxes stacked on each inbound pallet (default PALLET_STACKING.defaultBoxes). */
  palletBoxes?:number;
  /** Conveyor only: 자동 생성 — the belt start spawns boxes (or loaded pallets in pallet-inbound mode). Newly placed conveyors
   * get false (cargo only enters through the flow); absent = legacy scenes, treated as on. */
  autoSpawn?:boolean;
  /** Conveyor line-end stopper (default true): on = boxes stop at the line end, off = they run off (passed). */
  stopper?:boolean;
  /** Pallet-inbound conveyor only: 셔틀 구역 — floor points where the receiving AMR takes the pallet when no unload stage
   * takes it directly (instead of its own home). Several allowed; the nearest free one is used. */
  shuttleZones?:{x:number;z:number}[];
  /** Robot/forklift/AGV/AMR: floor-click stop points (replace placed docks): unload = 하역, service = 교체, stage = 출하 대기,
   * rackDrop = Rack_m 하차, ship = 출고. The sim turns each into a virtual dock (domain/layout/stopPoints). */
  stopPoints?:{role:StopRole;x:number;z:number;yaw:number;acceptGrade?:DockAcceptGrade}[];
  /** AGV only: 경로 ? floor waypoints (editor clicks) the AGV follows while it carries Rack_m (bay → drop; reversed on the
   * way back). Empty / absent = the planner picks the route. */
  agvPath?:{x:number;z:number}[];
  /** Conveyor role: "box" spawns boxes (default), "inbound" = 입고, "fed" = boxes only come from
   * a depalletizing robot (no spawning), "outbound" = 출고 pallet conveyor, "ship" = box outbound.
   * A stacker-crane link specialises inbound/outbound as crane infeed/outfeed (see isCraneLinkedConveyor). */
  conveyorRole?:ConveyorRole;
  /** Dock role: "ship" = outbound sink (default), "unload" = depalletizing station (a robot unloads the pallet onto a belt).
   * Pallet cycle: "service" = shuttle AMR pallet swap point, "palletSource" = empty pallet stack (infinite),
   * "rackDrop" = Rack_m drop point in the rack zone, "stage" = floor spot next to the outbound robot (rack pallet → ship belt). */
  dockRole?:"ship"|"unload"|"service"|"palletSource"|"rackDrop"|"stage";
  /** Robot role: "palletize" = belt -> pallet (default), "depalletize" = unload-dock pallet -> belt. */
  robotRole?:"palletize"|"depalletize";
  /** Pedestal under the arm (absent = "none", floor). */
  robotPedestal?:"none"|"base"|"place";
  /** Robot only: arm model. "default" (omitted) = RobotArm.glb, "demo" = src/demo/models/RobotArm.glb. */
  robotModel?:"default"|"demo";
  /** 서버에서 받은 에셋(<프로젝트>/Assets/<id>@<version>)으로 배치한 설비. 프로젝트 manifest.assets 로 기록된다 */
  serverAsset?:{id:string;version:string};
  /** Pedestal turn relative to the robot yaw, degrees (absent = 0: turns with the robot). Visual + pallet footprint only. */
  robotPedestalYaw?:number};
/** "inbound" = 입고, "outbound" = 출고. 구버전 "craneIn"/"craneOut" 은 migrateConveyorRole 이 입고/출고로 옮긴다. */
export type ConveyorRole="box"|"inbound"|"fed"|"outbound"|"ship";
/** rail_in_out.glb 가변 길이로 그리는 역할 (공장 입하/출하·박스 출하, 크레인에 링크된 입출고 포함). */
export const isRailInOutRole=(role?:ConveyorRole)=>role==="inbound"||role==="outbound"||role==="ship";
/** 구버전 크레인 전용 역할을 입고/출고로 옮긴다. */
export function migrateConveyorRole(role?: string): ConveyorRole | undefined {
  if (role === "craneIn") return "inbound";
  if (role === "craneOut") return "outbound";
  if (role === "box" || role === "inbound" || role === "fed" || role === "outbound" || role === "ship") return role;
  return undefined;
}

/** Forklift role, including the legacy "rack" value saved by older scenes. */
export const isForkliftRole = (role: string | undefined) => role === "forklift" || role === "rack";
/** Model an AMR role renders with: a role change never swaps the model, so roles are offered only within one family. */
export type AmrModel = "amr" | "forklift" | "agv";
export const amrModelOf = (role: string | undefined): AmrModel => (isForkliftRole(role) ? "forklift" : role === "agv" ? "agv" : "amr");

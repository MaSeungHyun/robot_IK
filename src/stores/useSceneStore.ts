import { migrateRobotArmPlace } from "@/domain/layout/placeMigration";
import { migrateFactoryShell } from "@/domain/layout/factoryShellMigration";
import { create } from "zustand";
import { migrateTemplateDocks } from "@/domain/layout/dockMigration";
import { isRailInOutRole, migrateConveyorRole } from "../types/layout";
import type { EquipmentKind,EquipmentPose,SceneEquipment,EquipmentSettings,ConveyorTurn,FloorSize } from "../types/layout";
import { DEFAULT_LAYOUT,ROBOT_REACH_MAX,SIMULATOR_CONFIG as C,EDITOR_HISTORY_LIMIT,FLOOR_CONFIG } from "../constants/simulatorLayout";
import { useSimulationStore } from "./useSimulationStore";
import { useViewportSettingsStore } from "./useViewportSettingsStore";
import { validateScene } from "@/domain/amr/navigation/sceneValidation";
import { applyConveyorLengthChange } from "@/domain/conveyor/applyConveyorLength";
import { beltConnections,extendBelt,snapBeltLength } from "@/domain/conveyor/conveyorLayout";
import { lineConveyorIds,lineScannerIds,scannerExtension,scannerOutletTaken } from "@/domain/conveyor/scannerBelt";
import { CONVEYOR_LAYOUT, RAIL_IN_OUT_LENGTH } from "@/constants/conveyorLayoutConfig";
import { snapRailInOutLength } from "@/constants/railInOutConveyor";
import { SCENE_TEMPLATES } from "@/constants/sceneTemplates";
import type { SceneTemplate, TemplateCamera, TemplateLighting, TemplateProp } from "@/types/sceneTemplate";
import { placementDefaults } from "@/constants/equipmentDefaults";
import { snapLine } from "@/domain/conveyor/conveyorSnap";
import { DEFAULT_BELT_SPEED, migrateSettings, unrealisticWarning } from "@/domain/simulation/equipmentSpeeds";
import { log, useLogStore } from "@/stores/useLogStore";
import { LINK_RULES, linkTypeFor, type LinkType, type SceneLink } from "@/types/links";
import { isSceneLinkAllowed, pruneInvalidLinks } from "@/domain/layout/linkConstraints";
import { useLinkModeStore } from "@/stores/useLinkModeStore";
import { DOOR_CONFIG } from "@/constants/door";
import { snapDoorToWall } from "@/domain/room/roomWalls";
import { applyPalletMounts, releaseMounts } from "@/domain/layout/palletMount";
import { onRobotPedestalsChange, robotMountAt } from "@/domain/layout/robotPedestals";
import type { ArrayGroupPatch } from "@/domain/layout/arrayGroup";
import { afterArrayMembersRemoved, applyArrayPose, arrayGroupMembers, arrayMemberId, canAddArrayModifier, clearArrayMembership, copyOriginSettings, defaultArrayParams, expandRemovedArrayIds, groupIdOf, isArrayApplyUnchanged, memberSettings, migrateSceneModifiers, modifierFromParams, planArray, setOriginModifier, snapshotArrayCopies, syncArrayLineLabels, syncArrayOrigins } from "@/domain/layout/arrayGroup";

/** select: pick only (no gizmo); translate/rotate: gizmo mode on the selection. */
export type EditorTool="select"|"translate"|"rotate";
/** All selected ids (multi-select), primary/active (`selected`) last. Falls back to `selected` alone when `selection` is stale. */
export function selectedIds(state:{objects:SceneEquipment[];selected:string|null;selection:string[]}):string[]{
  if(!state.selected)return [];
  const ids=state.selection.includes(state.selected)?state.selection.filter(id=>id!==state.selected&&state.objects.some(o=>o.id===id)):[];
  return [...ids,state.selected];
}
export const EQUIPMENT_NAMES:Record<EquipmentKind,string>={robot:"로봇",pallet:"팔레트",conveyor:"컨베이어",amr:"AMR",dock:"팔레트 적치장",scanner:"스캐너",floor:"바닥/벽",rack:"랙",door:"문",rail:"팔레트 분배 레일",transfer:"트랜스퍼 리프트",crane:"스태커 크레인"};

/** Display label for the equipment kind (and amrRole / rackType), without changing JSON schema ids. */
export function equipmentDisplayKind(kind:EquipmentKind,settings?:{amrRole?:string;rackType?:string}|null):string{
  if(kind==="amr"){
    if(settings?.amrRole==="forklift"||settings?.amrRole==="rack")return "Forklift";
    if(settings?.amrRole==="agv")return "AGV";
    return "AMR";
  }
  if(kind==="rack"&&settings?.rackType==="mobile")return "Moving Rack";
  if(kind==="rack"&&settings?.rackType==="asrs")return "AS/RS 랙";
  if(kind==="dock")return "팔레트 적치장";
  return EQUIPMENT_NAMES[kind];
}

/** True when name looks like an auto-generated kind+number (or legacy role label), safe to retitle from settings. */
export function isAutoEquipmentName(name:string,kind:EquipmentKind):boolean{
  const escaped=EQUIPMENT_NAMES[kind].replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  if(new RegExp("^"+escaped+"\\s*\\d+$").test(name))return true;
  if(kind==="amr")return /^(AMR|AGV|Forklift|지게차|포크리프트|출하\s*AMR|셔틀(\s*AMR)?)(\s*\d+)?$/i.test(name.trim());
  if(kind==="rack")return /^(랙|Moving\s*Rack|Rack_m|Rack\s*m|AS\/RS\s*랙)(\s*\d+)?$/i.test(name.trim());
  if(kind==="dock")return /^(출고\s*구역|팔레트\s*적치장)(\s*\d+)?$/.test(name.trim());
  return false;
}

/** Name written onto SceneEquipment: role type only for Vehicle / Moving Rack / dock (no numeric suffix). */
export function equipmentAssignedName(kind:EquipmentKind,settings:{amrRole?:string;rackType?:string}|null|undefined,seq:number):string{
  if(kind==="amr"||kind==="dock"||(kind==="rack"&&settings?.rackType==="mobile"))return equipmentDisplayKind(kind,settings);
  return EQUIPMENT_NAMES[kind]+" "+seq;
}
/** Keeps a floor's edges on the 1-unit grid: odd sizes center on .5, even sizes on whole units. */
export function snapFloorCenter(value:number,size:number){const cell=FLOOR_CONFIG.cell,offset=(size/cell)%2?cell/2:0;return Math.round((value-offset)/cell)*cell+offset;}
export function normalizeFloor(size:Partial<FloorSize>|undefined,current:FloorSize={width:1,depth:1,wallHeight:0}):FloorSize|null{
  const next={...current,...size};
  const cells=(v:number)=>Number.isInteger(v)&&v>=1&&v<=FLOOR_CONFIG.maxSize;
  if(!cells(next.width)||!cells(next.depth)||!Number.isFinite(next.wallHeight)||next.wallHeight<0||next.wallHeight>FLOOR_CONFIG.maxWallHeight)return null;
  return next;
}
const snapFloor=(object:SceneEquipment):SceneEquipment=>object.kind==="floor"&&object.floor?{...object,x:snapFloorCenter(object.x,object.floor.width),z:snapFloorCenter(object.z,object.floor.depth)}:object;
const settings=():EquipmentSettings=>({speed:1,reach:C.reach,capacity:40,spawnInterval:8,enabled:true});
/** Defaults (and legacy/preset values) in real units for `kind`. Exported for the template export snippet (scripts/export-scene-template.devtools.js). */
const DOOR_DEFAULTS:Partial<EquipmentSettings>={doorWidth:DOOR_CONFIG.width,doorHeight:DOOR_CONFIG.height,doorOpen:false};
/** Robot reach edits above the arm's max are clamped to ROBOT_REACH_MAX. */
const clampReach=(values:Partial<EquipmentSettings>)=>values.reach!==undefined&&values.reach>ROBOT_REACH_MAX?{...values,reach:ROBOT_REACH_MAX}:values;
// Inbound/outbound/ship conveyors without an explicit beltSpeed/speed (templates 04/05) run at DEFAULT_BELT_SPEED (1 m/s); robot pick belts keep the legacy 0.25 m/s.
export const settingsFor=(kind:EquipmentKind,values?:Partial<EquipmentSettings>|null):EquipmentSettings=>migrateSettings(kind,{...settings(),...(kind==="door"?DOOR_DEFAULTS:{}),...(kind==="conveyor"&&isRailInOutRole(values?.conveyorRole)&&values?.beltSpeed===undefined&&values?.speed===undefined?{beltSpeed:DEFAULT_BELT_SPEED}:{}),...values});
/** Doors snap flush to a nearby wall plane (see snapDoorToWall). */
const snapDoor=(object:SceneEquipment,config:EquipmentSettings|undefined,objects:SceneEquipment[]):SceneEquipment=>object.kind==="door"?{...object,...snapDoorToWall(object,config?.doorWidth??DOOR_CONFIG.width,objects)}:object;
/** Pallets mounted on any of `amrIds` (they belong to the AMR: deleted / copied with it). */
const mountedPallets=(objects:SceneEquipment[],settings:Record<string,EquipmentSettings>,amrIds:ReadonlySet<string>)=>objects.filter(o=>o.kind==="pallet"&&!!settings[o.id]?.mountedOn&&amrIds.has(settings[o.id].mountedOn!));
/** An AMR that is no longer a shuttle (pallet/box AMR, forklift, AGV) loses its mounted pallet: it is deleted, never dropped to the floor (same undo step). */
const pruneMounts=(state:{objects:SceneEquipment[];links:SceneLink[]},settings:Record<string,EquipmentSettings>,ids:readonly string[])=>{
  const amrs=new Set(ids.filter(id=>settings[id]?.amrRole!==undefined&&settings[id].amrRole!=="shuttle"&&state.objects.some(o=>o.id===id&&o.kind==="amr")));
  const gone=new Set(mountedPallets(state.objects,settings,amrs).map(o=>o.id));
  if(!gone.size)return {settings};
  const next={...settings};for(const id of gone)delete next[id];
  return {settings:next,objects:state.objects.filter(o=>!gone.has(o.id)),links:state.links.filter(l=>!gone.has(l.from)&&!gone.has(l.to))};
};
/** Remap id-valued settings on a pasted copy. A complete array group keeps a remapped modifier; a partial copy becomes independent. */
const remapCopiedSettings=(kind:EquipmentKind,config:EquipmentSettings,idMap:Map<string,string>,groupMap:Map<string,string>):EquipmentSettings=>{
  let next=migrateSettings(kind,{...config});
  const groupId=groupIdOf(next);
  const owned=next.modifiers?.find((entry)=>entry.type==="array")?.id;
  const mapped=(owned&&groupMap.get(owned))||(groupId?groupMap.get(groupId):undefined);
  if(!mapped)next=clearArrayMembership(next);
  else{
    if(next.arrayGroup)next={...next,arrayGroup:{...next.arrayGroup,id:mapped}};
    if(next.modifiers)next={...next,modifiers:next.modifiers.map((entry)=>{
      if(entry.type!=="array")return entry;
      const copied={...entry,id:groupMap.get(entry.id)??entry.id};
      delete copied.cachedMembers;
      delete copied.cachedLinks;
      return copied;
    })};
  }
  if(next.mountedOn){const mappedOn=idMap.get(next.mountedOn);if(mappedOn)next={...next,mountedOn:mappedOn};else{next={...next};delete next.mountedOn;}}
  if(next.forkliftBackupFor){const mappedFor=idMap.get(next.forkliftBackupFor);if(mappedFor)next={...next,forkliftBackupFor:mappedFor};else{next={...next};delete next.forkliftBackupFor;}}
  return next;
};
interface SceneState{
  inspected:string|null;inspect:(id:string|null)=>void;
  past:SceneSnapshot[];future:SceneSnapshot[];undo:()=>void;redo:()=>void;
  objects:SceneEquipment[];settings:Record<string,EquipmentSettings>;selected:string|null;pending:EquipmentKind|null;/** Settings applied to the next placed `pending` object (asset rail presets). */pendingPreset:Partial<EquipmentSettings>|null;editing:boolean;tool:EditorTool;errors:string[];nextId:number;
  select:(id:string|null)=>void;
  /** Viewport click: a grouped rack first selects the whole group, a second click on a member selects just that rack. */
  selectInViewport:(id:string|null)=>void;
  /** Multi-select ids (see selectedIds; `selected` stays the primary/active one for the single-select API). */
  selection:string[];
  /** Shift/Ctrl+click: add/remove `id`; the clicked one becomes primary, removing it promotes the previous one. */
  toggleSelect:(id:string)=>void;
  /** One undo step: removes all ids. */
  removeMany:(ids:string[])=>void;
  /** One undo step: patch per id (object or function of that id's current settings); returns the changed count. */
  updateSettingsMany:(ids:string[],values:Partial<EquipmentSettings>|((config:EquipmentSettings,id:string)=>Partial<EquipmentSettings>))=>number;
  /** One undo step: several pose changes (group move). */
  updatePoses:(changes:{id:string;pose:Partial<EquipmentPose>}[])=>void;setPending:(kind:EquipmentKind|null,preset?:Partial<EquipmentSettings>|null)=>void;setTool:(tool:EditorTool)=>void;
  add:(kind:EquipmentKind,pose:Partial<EquipmentPose>&{floor?:FloorSize;elevation?:number})=>void;updateFloor:(id:string,size:Partial<FloorSize>)=>void;updatePose:(id:string,pose:Partial<EquipmentPose>)=>void;updateConveyorLength:(id:string,length:number)=>void;
  /** Length + centre together (end-handle drag). preview skips undo; commit records one step from the drag start; cancel restores it. */
  updateConveyorSpan:(id:string,length:number,pose:{x:number;z:number},mode:"preview"|"commit"|"cancel")=>void;
  extendConveyor:(id:string,turn:ConveyorTurn)=>void;
  /** Adds a copy (new id/name, same pose/props/settings) and selects it; returns its id. */
  duplicate:(object:SceneEquipment,settings:EquipmentSettings)=>string|null;
  /** One undo step: copies many objects (new ids/names, same relative poses), remaps links between them, and selects the copies. */
  duplicateMany:(items:{object:SceneEquipment;settings:EquipmentSettings}[],links:SceneLink[],selectIds?:string[])=>string[]|null;
  /** Apply array-modifier settings (count/offsets/labels) as one undo step. */
  applyArray:(id:string,patch:ArrayGroupPatch)=>void;
  applyRackArray:(id:string,patch:ArrayGroupPatch)=>void;
  /** Add a modifier card to the origin object (Array to start). */
  addModifier:(id:string,type:"array")=>void;
  /** Remove a modifier and delete its generated copies (one undo step). */
  removeModifier:(id:string,modifierId?:string)=>void;
  /** Apply (bake) an array modifier: members become independent objects. */
  applyModifier:(id:string)=>void;
  ungroupArray:(id:string)=>void;
  updateSettings:(id:string,values:Partial<EquipmentSettings>)=>void;remove:(id:string)=>void;
  /** Shuttle AMR '팔레트 포함': mounts a new pallet on its deck (on) or removes the mounted one (off); one undo step. */
  setCarriedPallet:(amrId:string,on:boolean)=>void;
  edit:()=>void;complete:()=>void;clear:()=>void;example:()=>void;
  /** lenient: 저장된 프로젝트처럼 배치 검증에 걸려도 장면을 올리고, 오류는 로그 경고로 남긴다 (재생은 편집 상태에서 막힌다). */
  loadTemplate: (template: SceneTemplate, options?: { lenient?: boolean }) => boolean;
  /** GLB props of the last loaded template (static decor, not part of undo history); cleared by clear(). */
  props: readonly TemplateProp[];
  /** Lighting preset of the last loaded template (null = default lights); cleared by clear(). */
  lighting: TemplateLighting | null;
  /** Camera defaults of the last loaded template (view + bookmarks); cleared by clear(). */
  camera: TemplateCamera | null;
  /** Scripted show id of the last loaded template (src/demo, e.g. "car-door-asrs"); null = none. Cleared by clear(). */
  demo: string | null;
  /** Equipment relations (🔗); see docs/linking-design.md. */
  links:SceneLink[];nextLinkId:number;
  /** Global "자동 연결": unlinked relations use the nearest target (false: wait + "링크 없음"). Saved in templates. */
  autoConnect:boolean;setAutoConnect:(value:boolean)=>void;
  /** Adds a link (edit mode, valid kind pair, no duplicate); returns whether it was added. */
  addLink:(link:Omit<SceneLink,"id">)=>boolean;removeLink:(id:string)=>void;
}
type SceneSnapshot=Pick<SceneState,"objects"|"settings"|"selected"|"selection"|"nextId"|"links"|"nextLinkId">;
const snapshot=(state:SceneState):SceneSnapshot=>({objects:state.objects,settings:state.settings,selected:state.selected,selection:state.selection,nextId:state.nextId,links:state.links,nextLinkId:state.nextLinkId});
const history=(state:SceneState)=>state.editing?{past:[...state.past,snapshot(state)].slice(-EDITOR_HISTORY_LIMIT),future:[]}:{};
/** Log validateScene issues as warnings; skip messages already in the log (repeat PLAY). */
function logSceneValidationWarnings(errors:string[]){
  if(!errors.length)return;
  const logged=new Set(useLogStore.getState().entries.filter((entry)=>entry.level==="warning").map((entry)=>entry.message));
  for(const message of errors)if(!logged.has(message))log("warning",message);
}
/** Snapshot taken at the start of an end-handle drag so preview updates are not undo steps. */
let spanDragBase: SceneState | null = null;
export const useSceneStore=create<SceneState>((set,get)=>({
  past:[],future:[],
  inspected:null,inspect:id=>set(id?{inspected:id,selected:id}:{inspected:null}),
  undo:()=>{const state=get();if(!state.editing||!state.past.length)return;set({...state.past[state.past.length-1],past:state.past.slice(0,-1),future:[snapshot(state),...state.future],pending:null,errors:[]});},
  redo:()=>{const state=get();if(!state.editing||!state.future.length)return;set({...state.future[0],past:[...state.past,snapshot(state)].slice(-EDITOR_HISTORY_LIMIT),future:state.future.slice(1),pending:null,errors:[]});},
  props:[],lighting:null,camera:null,demo:null,objects:[],settings:{},links:[],nextLinkId:1,autoConnect:useViewportSettingsStore.getState().autoConnect,setAutoConnect:autoConnect=>{if(get().editing){set({autoConnect});useViewportSettingsStore.getState().setAutoConnectDefault(autoConnect);}},selected:null,selection:[],pending:null,pendingPreset:null,editing:true,tool:"translate",errors:[],nextId:1,
  // Link mode (🔗) owns equipment clicks: nothing gets newly selected until it is turned off.
  select:selected=>{const state=get();if(selected&&state.editing&&useLinkModeStore.getState().active)return;if(state.selected!==selected||state.inspected!==null||state.selection.length>1)set({selected,selection:selected?[selected]:[],inspected:null});},
  selectInViewport:id=>{
    const state=get();
    if(id&&state.editing&&useLinkModeStore.getState().active)return;
    if(!id){if(state.selected!==null||state.selection.length||state.inspected!==null)set({selected:null,selection:[],inspected:null});return;}
    const groupId=groupIdOf(state.settings[id]);
    const members=groupId?arrayGroupMembers(state.objects,state.settings,groupId):[];
    if(members.length<2){if(state.selected!==id||state.inspected!==null||state.selection.length>1)set({selected:id,selection:[id],inspected:null});return;}
    const current=selectedIds(state);
    const groupSelected=members.every(entry=>current.includes(entry.object.id))&&current.length===members.length;
    if(groupSelected){set({selected:id,selection:[id],inspected:null});return;}
    set({selected:id,selection:members.map(entry=>entry.object.id),inspected:null});
  },
  toggleSelect:id=>{
    const state=get(),ids=selectedIds(state);
    if(state.editing&&useLinkModeStore.getState().active)return;
    if(!ids.includes(id)){set({selected:id,selection:[...ids,id],inspected:null});return;}
    const rest=ids.filter(entry=>entry!==id);
    set({selected:rest[rest.length-1]??null,selection:rest,inspected:null});
  },
  removeMany:ids=>{
    const state=get();if(!state.editing)return;
    const gone=new Set(ids.filter(id=>state.settings[id]));if(!gone.size)return;
    expandRemovedArrayIds(state.objects,state.settings,gone);
    for(const p of mountedPallets(state.objects,state.settings,gone))gone.add(p.id);
    const removed=[...gone].flatMap(id=>{const group=state.settings[id]?.arrayGroup;return group?[{id,group}]:[];});
    let next={...state.settings};for(const id of gone){delete next[id];next=releaseMounts(next,id);}
    const objects=state.objects.filter(o=>!gone.has(o.id));
    next=afterArrayMembersRemoved(objects,next,removed);
    set({...history(state),objects,links:state.links.filter(l=>!gone.has(l.from)&&!gone.has(l.to)),settings:next,selected:state.selected&&gone.has(state.selected)?null:state.selected,selection:state.selection.filter(id=>!gone.has(id)),errors:[]});
  },
  updateSettingsMany:(ids,values)=>{
    const state=get(),next={...state.settings};let count=0,capacity=false;
    const size=(value:number|undefined,max:number)=>value===undefined||(Number.isFinite(value)&&value>=DOOR_CONFIG.minSize&&value<=max);
    for(const id of ids){
      const config=state.settings[id];if(!config)continue;
      const raw=typeof values==="function"?values(config,id):values,patch=clampReach(raw);
      if(patch.defectRate!==undefined&&(!Number.isFinite(patch.defectRate)||patch.defectRate<0||patch.defectRate>1))continue;
      if(!size(patch.doorWidth,DOOR_CONFIG.maxWidth)||!size(patch.doorHeight,DOOR_CONFIG.maxHeight))continue;
      if(Object.entries(patch).every(([key,value])=>config[key as keyof EquipmentSettings]===value))continue;
      next[id]={...config,...patch};count++;if(patch.capacity!==undefined)capacity=true;
    }
    if(!count)return 0;
    const labelTouched=ids.some((id)=>{
      const patch=typeof values==="function"?values(state.settings[id]!,id):values;
      return patch.lineLabel!==undefined||patch.showLineSign!==undefined;
    });
    if(labelTouched){
      const synced=syncArrayLineLabels(state.objects,next,ids);
      if(synced!==next)Object.assign(next,synced);
    }
    const pruned=pruneMounts(state,next,ids);
    const roleTouched=ids.some((id)=>{
      const patch=typeof values==="function"?values(state.settings[id]!,id):values;
      return patch.amrRole!==undefined||patch.rackType!==undefined;
    });
    const baseLinks=pruned.links??state.links;
    const links=roleTouched
      ?pruneInvalidLinks(baseLinks,{objects:pruned.objects??state.objects,settings:pruned.settings??next})
      :baseLinks;
    set({...history(state),...pruned,links,errors:[]});
    const first=state.objects.find(o=>ids.includes(o.id));
    const warning=typeof values==="function"?null:unrealisticWarning(first?.kind,values);
    if(warning)log("warning",`${count}개 설비: 비현실적인 설정값`,warning);
    if(!get().editing&&capacity)useSimulationStore.getState().reset();
    return count;
  },
  updatePoses:changes=>{
    const state=get();if(!state.editing)return;
    const byId=new Map(changes.map(c=>[c.id,c.pose]));
    let changed=false;
    const objects=state.objects.map(object=>{
      const pose=byId.get(object.id);if(!pose)return object;
      if(Object.entries(pose).every(([key,value])=>Math.abs(object[key as keyof EquipmentPose]-value)<1e-8))return object;
      changed=true;const moved={...object,...pose};
      if(object.kind==="robot"){const m=robotMountAt(moved.x,moved.z,false);return {...snapFloor(moved),elevation:m.elevation||undefined};}// [pedestal] lift onto / drop off a robot pedestal
      return object.kind==="conveyor"||object.kind==="scanner"?snapLine(moved,state.objects):object.kind==="door"?snapDoor(moved,state.settings[object.id],state.objects):snapFloor(moved);
    });
    if(changed){const mounted=applyPalletMounts({objects,settings:state.settings},changes.map(c=>c.id));set({...history(state),...mounted,settings:syncArrayOrigins(mounted.objects??objects,mounted.settings??state.settings,changes.map(c=>c.id)),errors:[]});}
  },setPending:(pending,preset=null)=>{const next=pending?preset:null;if(get().pending!==pending||get().pendingPreset!==next)set({pending,pendingPreset:next});},setTool:tool=>{if(get().tool!==tool)set({tool});},
  add:(kind,pose)=>{
    if(!get().editing)return;
    set(state=>{
      const id=`${kind}-${state.nextId}`,initial:SceneEquipment={...DEFAULT_LAYOUT[kind],...pose,id,kind,name:equipmentAssignedName(kind,{...placementDefaults(kind,state.pending===kind?state.pendingPreset:null),...(state.pending===kind?state.pendingPreset:null)},state.nextId)};
      if(kind==="floor")initial.floor=normalizeFloor(pose.floor)??{width:1,depth:1,wallHeight:0};
      const config=settingsFor(kind,{...placementDefaults(kind,state.pending===kind?state.pendingPreset:null),...(state.pending===kind?state.pendingPreset:null)});
      // 입고/출고/박스 출하는 rail_in_out.glb 가변 길이 (기본 12 m). 받은 기본 컨베이어는 rail.glb 길이.
      if(kind==="conveyor"&&!initial.conveyorLength){
        if(isRailInOutRole(config.conveyorRole)) initial.conveyorLength=RAIL_IN_OUT_LENGTH;
        else if(config.serverAsset) initial.conveyorLength=CONVEYOR_LAYOUT.length;
      }
      let object=kind==="conveyor"||kind==="scanner"?snapLine(initial,state.objects):kind==="door"?snapDoor(initial,config,state.objects):snapFloor(initial);
      // [pedestal] a robot added over robot_base / robot_arm_place sits on its top face (base: XZ centre).
      if(kind==="robot"&&pose.elevation===undefined){const m=robotMountAt(object.x,object.z,true);object={...object,x:m.x,z:m.z,...(m.elevation?{elevation:m.elevation}:{})};}
      const scene=applyPalletMounts({objects:[...state.objects,object],settings:{...state.settings,[id]:config}},[id]);
      // A new shuttle AMR comes with its pallet mounted on the deck (the cycle swaps it, it never starts empty).
      if(kind==="amr"&&config.amrRole==="shuttle"){
        const palletId=`pallet-${state.nextId+1}`;
        scene.objects=[...scene.objects,{...DEFAULT_LAYOUT.pallet,x:object.x,z:object.z,yaw:object.yaw,id:palletId,kind:"pallet",name:`${EQUIPMENT_NAMES.pallet} ${state.nextId+1}`}];
        scene.settings={...scene.settings,[palletId]:settingsFor("pallet",{mountedOn:id})};
        return {...history(state),...scene,selected:id,pending:null,pendingPreset:null,nextId:state.nextId+2,errors:[]};
      }
      return {...history(state),...scene,selected:id,pending:null,pendingPreset:null,nextId:state.nextId+1,errors:[]};
    });
  },
  duplicate:(source,config)=>{
    const ids=get().duplicateMany([{object:source,settings:config}],[],[source.id]);
    return ids?.[0]??null;
  },
  duplicateMany:(items,links,selectIds)=>{
    const state=get();
    if(!state.editing||!items.length)return null;
    const used=new Set(state.objects.map((object)=>object.id));
    let nextId=state.nextId;
    const alloc=(kind:string)=>{while(used.has(`${kind}-${nextId}`))nextId++;const id=`${kind}-${nextId++}`;used.add(id);return id;};
    const idMap=new Map<string,string>(),seqMap=new Map<string,number>();
    for(const item of items){
      const seq=nextId;
      idMap.set(item.object.id,alloc(item.object.kind));
      seqMap.set(item.object.id,seq);
    }
    const groupMap=new Map<string,string>(),seenGroups=new Set<string>();
    for(const item of items){
      const gid=groupIdOf(item.settings)??item.settings.modifiers?.find((entry)=>entry.type==="array")?.id;
      if(!gid||seenGroups.has(gid))continue;
      seenGroups.add(gid);
      const members=items.filter((other)=>groupIdOf(other.settings)===gid||other.settings.modifiers?.some((entry)=>entry.type==="array"&&entry.id===gid));
      const owner=items.find((other)=>other.settings.modifiers?.some((entry)=>entry.type==="array"&&entry.id===gid));
      if(!owner||members.length<2)continue;
      const newOwnerId=idMap.get(owner.object.id);
      if(newOwnerId)groupMap.set(gid,"mod-array-"+newOwnerId);
    }
    const objects=[...state.objects];
    const settings={...state.settings};
    const created:string[]=[];
    for(const item of items){
      const source=item.object,id=idMap.get(source.id)!,seq=seqMap.get(source.id)!;
      objects.push({...source,...(source.floor?{floor:{...source.floor}}:{}),id,name:equipmentAssignedName(source.kind,item.settings,seq)});
      settings[id]=remapCopiedSettings(source.kind,item.settings,idMap,groupMap);
      created.push(id);
    }
    const selectSource=selectIds?.length?selectIds:items.map((item)=>item.object.id);
    const selection=selectSource.flatMap((id)=>{const mapped=idMap.get(id);return mapped?[mapped]:[];});
    let nextLinkId=state.nextLinkId;
    const usedLink=new Set(state.links.map((link)=>link.id));
    const allocLink=()=>{let id=`L-${String(nextLinkId).padStart(3,"0")}`;while(usedLink.has(id)){nextLinkId++;id=`L-${String(nextLinkId).padStart(3,"0")}`;}usedLink.add(id);nextLinkId++;return id;};
    const added=links.flatMap((link)=>{
      const from=idMap.get(link.from),to=idMap.get(link.to);
      return from&&to?[{id:allocLink(),type:link.type,from,to}]:[];
    });
    const nextLinks=pruneInvalidLinks([...state.links,...added],{objects,settings});
    const selected=selection[selection.length-1]??created[created.length-1]??null;
    set({...history(state),objects,settings,links:nextLinks,selected,selection,pending:null,pendingPreset:null,nextId,nextLinkId,errors:[]});
    return selection.length?selection:created;
  },
  applyArray:(id,patch)=>{
    const state=get();
    if(!state.editing)return;
    const plan=planArray(state.objects,state.settings,id,patch);
    if(!plan)return;
    if(isArrayApplyUnchanged(plan,state.objects,state.settings))return;
    if(plan.keepModifier&&plan.meta.enabled===false){
      const members=arrayGroupMembers(state.objects,state.settings,plan.meta.id);
      if(members.some(entry=>entry.object.id!==plan.leaderId)){
        const cache=snapshotArrayCopies(state.objects,state.settings,state.links,members,plan.leaderId);
        plan.meta={...plan.meta,cachedMembers:cache.cachedMembers,cachedLinks:cache.cachedLinks};
      }
    }
    const gone=new Set(plan.removeIds);
    for(const pallet of mountedPallets(state.objects,state.settings,gone))gone.add(pallet.id);
    let objects=state.objects.filter(object=>!gone.has(object.id));
    let settings={...state.settings};
    let links=state.links.filter(link=>!gone.has(link.from)&&!gone.has(link.to));
    for(const removed of gone){delete settings[removed];settings=releaseMounts(settings,removed);}
    if(plan.ungroup){
      const keep=plan.keep[0];
      objects=objects.map(object=>object.id===keep.id?applyArrayPose(object,keep.pose):object);
      if(settings[keep.id])settings[keep.id]=plan.keepModifier?setOriginModifier(settings[keep.id],plan.meta):clearArrayMembership(settings[keep.id]);
      set({...history(state),objects,settings,links,selected:keep.id,selection:[keep.id],errors:[]});
      return;
    }
    const leader=settings[plan.leaderId];
    if(!leader)return;
    const source=objects.find(object=>object.id===plan.leaderId)??objects.find(object=>object.id===id);
    if(!source)return;
    settings[plan.leaderId]=setOriginModifier(leader,plan.meta);
    const leaderNow=settings[plan.leaderId];
    const base=copyOriginSettings(leaderNow,source.kind);
    for(const item of plan.keep){
      objects=objects.map(object=>object.id===item.id?applyArrayPose(object,item.pose):object);
      if(item.id===plan.leaderId){
        const rest=memberSettings(leaderNow,plan.meta,item.index);
        delete rest.arrayGroup;
        settings[item.id]={...settings[item.id],...rest};
        continue;
      }
      const current=settings[item.id]??base;
      settings[item.id]=migrateSettings(source.kind,{...base,...current,...memberSettings(leaderNow,plan.meta,item.index)});
    }
    for(const item of plan.create){
      const snapshot=item.snapshot;
      const preferredId=snapshot&&!objects.some(object=>object.id===snapshot.object.id)?snapshot.object.id:arrayMemberId(plan.leaderId,item.index);
      if(objects.some(object=>object.id===preferredId))continue;
      const spawned=snapshot
        ?{...applyArrayPose(snapshot.object,item.pose),id:preferredId,name:snapshot.object.name}
        :{...applyArrayPose(source,item.pose),id:preferredId,name:source.name+" "+(item.index+1)};
      objects.push(spawned);
      const seed=snapshot?{...snapshot.settings}:{...base};
      settings[preferredId]=migrateSettings(source.kind,{...seed,...memberSettings(leaderNow,plan.meta,item.index,!snapshot)});
      for(const rider of snapshot?.riders??[]){
        if(objects.some(object=>object.id===rider.object.id))continue;
        objects.push({...rider.object});
        settings[rider.object.id]=migrateSettings(rider.object.kind,{...rider.settings,mountedOn:preferredId});
      }
    }
    if(plan.restoreLinks?.length){
      const ids=new Set(objects.map(object=>object.id));
      const have=new Set(links.map(link=>link.id));
      for(const link of plan.restoreLinks){
        if(!ids.has(link.from)||!ids.has(link.to))continue;
        if(!(link.type in LINK_RULES))continue;
        const type=link.type as LinkType;
        if(have.has(link.id)||links.some(existing=>existing.from===link.from&&existing.to===link.to&&existing.type===type))continue;
        links=[...links,{id:link.id,type,from:link.from,to:link.to}];
        have.add(link.id);
      }
    }
    const memberIds=arrayGroupMembers(objects,settings,plan.meta.id).map(entry=>entry.object.id);
    const selected=memberIds.includes(id)?id:plan.leaderId;
    set({...history(state),objects,settings,links:pruneInvalidLinks(links,{objects,settings,links}),selected,selection:memberIds,errors:[]});
  },
  applyRackArray:(id,patch)=>{get().applyArray(id,patch);},
  addModifier:(id,type)=>{
    const state=get();
    if(!state.editing||type!=="array")return;
    const object=state.objects.find(entry=>entry.id===id);
    const config=state.settings[id];
    if(!object||!config||!canAddArrayModifier(config))return;
    const modifier=modifierFromParams("mod-array-"+id,defaultArrayParams(),{enabled:true,origin:{x:object.x,z:object.z,yaw:object.yaw,y:object.elevation??0}});
    set({...history(state),settings:{...state.settings,[id]:setOriginModifier(config,modifier)},errors:[]});
  },
  removeModifier:(id)=>{
    const state=get();
    if(!state.editing)return;
    get().applyArray(id,{count:1});
  },
  applyModifier:(id)=>{
    const state=get();
    if(!state.editing)return;
    const groupId=groupIdOf(state.settings[id]);
    if(!groupId)return;
    const members=arrayGroupMembers(state.objects,state.settings,groupId);
    if(!members.length)return;
    const settings={...state.settings};
    for(const entry of members)settings[entry.object.id]=clearArrayMembership(settings[entry.object.id]);
    set({...history(state),settings,selected:id,selection:members.map(entry=>entry.object.id),errors:[]});
  },
  ungroupArray:(id)=>{get().applyModifier(id);},
  extendConveyor:(id,turn)=>{
    const state=get(),source=state.objects.find(o=>o.id===id&&(o.kind==="conveyor"||o.kind==="scanner"));
    if(!state.editing||!source)return;

    // A scanner extends from its tunnel exit (rail.glb at native length), like a conveyor from its end.
    const scanner=source.kind==="scanner";
    if(scanner?scannerOutletTaken(source,state.objects):beltConnections(state.objects).next.has(id))return;
    const pose=scanner?scannerExtension(source,turn):extendBelt(source,turn);
    const nextId=`conveyor-${state.nextId}`,object={...pose,id:nextId,kind:"conveyor" as const,name:`컨베이어 ${state.nextId}`};
    set({...history(state),objects:[...state.objects,object],settings:{...state.settings,[nextId]:scanner?settingsFor("conveyor",{...placementDefaults("conveyor"),...(state.settings[id]?.beltSpeed!==undefined?{beltSpeed:state.settings[id]!.beltSpeed}:{})}):{...state.settings[id]}},selected:nextId,pending:null,nextId:state.nextId+1,errors:[]});
  },
  updatePose:(id,pose)=>{
    if(!get().editing)return;
    const object=get().objects.find(object=>object.id===id);
    if(!object||Object.entries(pose).every(([key,value])=>Math.abs(object[key as keyof EquipmentPose]-value)<1e-8))return;
    const changed={...object,...pose},next=object.kind==="conveyor"||object.kind==="scanner"?snapLine(changed,get().objects):object.kind==="door"?snapDoor(changed,get().settings[id],get().objects):snapFloor(changed);
    set(state=>{const mounted=applyPalletMounts({objects:state.objects.map(object=>object.id===id?next:object),settings:state.settings},[id]);return {...history(state),...mounted,settings:syncArrayOrigins(mounted.objects??state.objects,mounted.settings??state.settings,[id]),errors:[]};});
  },
  updateConveyorLength:(id,length)=>{
    const state=get(),object=state.objects.find(o=>o.id===id);
    if(!state.editing||object?.kind!=="conveyor")return;
    const next=snapBeltLength(length,state.settings[id]?.conveyorRole);
    const applied=applyConveyorLengthChange(state.objects,state.settings,id,next);
    if(!applied)return;
    set({...history(state),objects:applied.objects,settings:applied.settings,errors:[]});
  },
  updateConveyorSpan:(id,length,pose,mode)=>{
    const state=get(),object=state.objects.find(o=>o.id===id);
    if(!state.editing||object?.kind!=="conveyor")return;
    if(mode==="cancel"){
      const base=spanDragBase; spanDragBase=null;
      if(base)set({objects:base.objects});
      return;
    }
    const nextLength=snapBeltLength(length,state.settings[id]?.conveyorRole);
    const next={...object,conveyorLength:nextLength,x:pose.x,z:pose.z};
    if(mode==="preview"){
      if(!spanDragBase)spanDragBase=state;
      set({objects:state.objects.map(o=>o.id===id?next:o)});
      return;
    }
    const base=spanDragBase??state;
    spanDragBase=null;
    const applied=applyConveyorLengthChange(base.objects,base.settings,id,nextLength,pose);
    if(!applied){
      set({objects:base.objects});
      return;
    }
    set({...history(base),objects:applied.objects,settings:applied.settings,errors:[]});
  },
  updateFloor:(id,size)=>{
    const state=get(),object=state.objects.find(object=>object.id===id);
    if(!state.editing||object?.kind!=="floor"||!object.floor)return;
    const floor=normalizeFloor(size,object.floor);
    if(!floor||(floor.width===object.floor.width&&floor.depth===object.floor.depth&&floor.wallHeight===object.floor.wallHeight))return;
    // Resize symmetrically about the center (the gizmo origin): no re-snap here, which would shift
    // the center by half a cell on odd/even size changes. Moving the floor re-aligns its edges.
    const next={...object,floor};
    set({...history(state),objects:state.objects.map(o=>o.id===id?next:o),errors:[]});
  },
  updateSettings:(id,input)=>{
    const values = clampReach(input);
    const state = get(), current = state.settings[id];
    if (!current) return;
    if (values.defectRate !== undefined && (!Number.isFinite(values.defectRate) || values.defectRate < 0 || values.defectRate > 1)) return;
    const size = (value: number | undefined, max: number) => value === undefined || (Number.isFinite(value) && value >= DOOR_CONFIG.minSize && value <= max);
    if (!size(values.doorWidth, DOOR_CONFIG.maxWidth) || !size(values.doorHeight, DOOR_CONFIG.maxHeight)) return;
    // Conveyor settings apply to the whole connected line (scanners are not belts and keep their own settings);
    // per-piece zones / stop points stay on the edited piece.
    // A free-standing scanner is part of its line too: only its belt speed is shared both ways.
    const editedKind = state.objects.find(object => object.id === id)?.kind;
    const lineEdit = editedKind === "conveyor" || editedKind === "scanner";
    const belts = lineEdit ? lineConveyorIds(state.objects, id) : new Set<string>();
    const scanners = lineEdit ? lineScannerIds(state.objects, id) : new Set<string>();
    const connected = new Set([id, ...belts, ...scanners]);
    const { shuttleZones: _zones, stopPoints: _stops, ...beltValues } = values;
    const speedValues: Partial<EquipmentSettings> = values.beltSpeed !== undefined ? { beltSpeed: values.beltSpeed } : {};
    const nextSettings = { ...state.settings };
    let changed = false;
    for (const target of connected) {
      const config = state.settings[target];
      if (!config) continue;
      const updates = target === id ? values : editedKind === "conveyor" && belts.has(target) ? beltValues : speedValues;
      if (!Object.keys(updates).length) continue;
      if (Object.entries(updates).every(([key, value]) => config[key as keyof EquipmentSettings] === value)) continue;
      nextSettings[target] = { ...config, ...updates };
      changed = true;
    }
    if (!changed) return;
    if (values.lineLabel !== undefined || values.showLineSign !== undefined) {
      const synced = syncArrayLineLabels(state.objects, nextSettings, [id]);
      if (synced !== nextSettings) Object.assign(nextSettings, synced);
    }
    const pruned = pruneMounts(state, nextSettings, [id]);
    let objects = pruned.objects ?? state.objects;
    if (values.amrRole !== undefined || values.rackType !== undefined || values.dockRole !== undefined) {
      objects = objects.map((o) => {
        if (o.id !== id || !isAutoEquipmentName(o.name, o.kind)) return o;
        const nextName = equipmentAssignedName(o.kind, nextSettings[id], 0);
        return nextName === o.name ? o : { ...o, name: nextName };
      });
    }
    const settings = pruned.settings ?? nextSettings;
    const baseLinks = pruned.links ?? state.links;
    if (values.conveyorRole !== undefined) {
      objects = objects.map((o) => {
        if (o.kind !== "conveyor" || (o.id !== id && !belts.has(o.id))) return o;
        const role = settings[o.id]?.conveyorRole;
        if (isRailInOutRole(role)) {
          const length = o.conveyorLength != null && o.conveyorLength > 0 ? snapRailInOutLength(o.conveyorLength) : RAIL_IN_OUT_LENGTH;
          return { ...o, conveyorLength: length };
        }
        return o;
      });
    }
    const links = (values.amrRole !== undefined || values.rackType !== undefined || values.conveyorRole !== undefined)
      ? pruneInvalidLinks(baseLinks, { objects, settings })
      : baseLinks;
    set({ ...history(state), ...pruned, objects, links, errors: [] });
    const object = objects.find(entry => entry.id === id) ?? state.objects.find(entry => entry.id === id);
    const warning = unrealisticWarning(object?.kind, values);
    if (warning) log("warning", `${object?.name ?? id}: 비현실적인 설정값`, warning);
    if(!get().editing&&values.capacity!==undefined)useSimulationStore.getState().reset();
  },
  setCarriedPallet:(amrId,on)=>{
    const state=get(),amr=state.objects.find(object=>object.id===amrId);
    if(!state.editing||!amr||amr.kind!=="amr")return;
    const mounted=state.objects.find(object=>object.kind==="pallet"&&state.settings[object.id]?.mountedOn===amrId);
    if(on===Boolean(mounted))return;
    set(current=>{
      if(mounted){
        const next={...current.settings};delete next[mounted.id];
        return {...history(current),objects:current.objects.filter(object=>object.id!==mounted.id),links:current.links.filter(link=>link.from!==mounted.id&&link.to!==mounted.id),settings:next,errors:[]};
      }
      const palletId=`pallet-${current.nextId}`;
      const objects=[...current.objects,{...DEFAULT_LAYOUT.pallet,x:amr.x,z:amr.z,yaw:amr.yaw,id:palletId,kind:"pallet" as const,name:`${EQUIPMENT_NAMES.pallet} ${current.nextId}`}];
      const settings={...current.settings,[palletId]:settingsFor("pallet",{mountedOn:amrId}),[amrId]:{...current.settings[amrId],amrRole:"shuttle" as const}};
      return {...history(current),objects,settings,nextId:current.nextId+1,errors:[]};
    });
  },
  remove:id=>{if(!get().editing||!get().settings[id])return;set(state=>{const gone=new Set([id]);expandRemovedArrayIds(state.objects,state.settings,gone);for(const pallet of mountedPallets(state.objects,state.settings,gone))gone.add(pallet.id);const removed=[...gone].flatMap(removedId=>{const group=state.settings[removedId]?.arrayGroup;return group?[{id:removedId,group}]:[];});let next={...state.settings};for(const g of gone){delete next[g];next=releaseMounts(next,g);}const objects=state.objects.filter(object=>!gone.has(object.id));next=afterArrayMembersRemoved(objects,next,removed);return {...history(state),objects,links:state.links.filter(link=>!gone.has(link.from)&&!gone.has(link.to)),settings:next,selected:state.selected&&gone.has(state.selected)?null:state.selected,selection:state.selection.filter(s=>!gone.has(s)),errors:[]};});},
  edit:()=>{if(get().editing)return;useSimulationStore.getState().reset();set({editing:true,errors:[],inspected:null});},
  complete:()=>{const state=get(),errors=validateScene(state.objects,state.settings,state.links);if(!errors.length)useSimulationStore.getState().reset();else logSceneValidationWarnings(errors);set({errors,editing:errors.length>0,pending:null,inspected:null});},
  clear:()=>{if(!get().editing)useSimulationStore.getState().reset();set({...history(get()),props:[],lighting:null,camera:null,demo:null,objects:[],settings:{},links:[],nextLinkId:1,autoConnect:useViewportSettingsStore.getState().autoConnect,selected:null,pending:null,editing:true,errors:[]});},
  loadTemplate: (source, options) => {
    const state = get();
    if (!state.editing) return false;
    // Placed docks other than 빈 팔레트 적치장 become stop points on their equipment (links retargeted).
    const template = migrateFactoryShell(migrateRobotArmPlace(migrateTemplateDocks(source)));
    const rawObjects = template.equipment.map((entry, index) => ({
      kind: entry.kind, x: entry.x, z: entry.z, yaw: entry.yaw, conveyorTurn: entry.conveyorTurn,
      ...(entry.conveyorPath ? { conveyorPath: entry.conveyorPath } : {}),
      ...(() => {
        const role = migrateConveyorRole(entry.settings?.conveyorRole);
        const length = entry.conveyorLength ?? (isRailInOutRole(role) ? RAIL_IN_OUT_LENGTH : entry.settings?.serverAsset ? CONVEYOR_LAYOUT.length : undefined);
        return length ? { conveyorLength: length } : {};
      })(),
      ...(entry.elevation ? { elevation: entry.elevation } : {}),
      ...(entry.floor ? { floor: { ...entry.floor } } : {}),
      id: `${entry.kind}-${index + 1}`, name: equipmentAssignedName(entry.kind, entry.settings, index + 1),
    }));
    const rawConfigs = Object.fromEntries(rawObjects.map((object, index) => {
      const raw = template.equipment[index].settings;
      const role = migrateConveyorRole(raw?.conveyorRole);
      const settings = raw && role !== raw.conveyorRole ? { ...raw, conveyorRole: role } : raw;
      return [object.id, settingsFor(object.kind, settings)];
    }));
    const migrated = migrateSceneModifiers(rawObjects, rawConfigs);
    const objects = migrated.objects;
    const configs = migrated.settings;
    // Template links reference equipment by index; invalid or out-of-range / role-mismatched entries are dropped.
    const links: SceneLink[] = [];
    const scene = { objects, settings: configs };
    for (const entry of template.links ?? []) {
      const from = objects[entry.from], to = objects[entry.to];
      if (!from || !to || linkTypeFor(from.kind, to.kind) !== entry.type) continue;
      const candidate = { type: entry.type, from: from.id, to: to.id };
      if (!isSceneLinkAllowed(candidate, { ...scene, links })) continue;
      if (links.some((link) => link.type === entry.type && link.from === from.id && link.to === to.id)) continue;
      links.push({ id: `L-${String(links.length + 1).padStart(3, "0")}`, ...candidate });
    }
    const errors = validateScene(objects, configs, links);
    if (errors.length) logSceneValidationWarnings(errors);
    if (errors.length && !options?.lenient) { set({ errors }); return false; }
    useLinkModeStore.getState().setSource(null);
    set({ ...history(state), props: template.props ?? [], lighting: template.lighting ?? null, camera: template.camera ?? null, demo: template.demo ?? null, objects, settings: configs, links, nextLinkId: links.length + 1, autoConnect: template.autoConnect ?? true, selected: null, inspected: null,
      pending: null, errors, nextId: objects.length + 1 });
    return true;
  },
  addLink:(link)=>{
    const state=get();
    if(!state.editing)return false;
    const from=state.objects.find(o=>o.id===link.from),to=state.objects.find(o=>o.id===link.to);
    if(!from||!to||!LINK_RULES[link.type]||linkTypeFor(from.kind,to.kind)!==link.type)return false;
    const candidate={...link,id:`L-${String(state.nextLinkId).padStart(3,"0")}`};
    if(!isSceneLinkAllowed(candidate,{objects:state.objects,settings:state.settings,links:state.links}))return false;
    if(state.links.some(l=>l.type===link.type&&l.from===link.from&&l.to===link.to))return false;
    const links=pruneInvalidLinks([...state.links,candidate],{objects:state.objects,settings:state.settings});
    if(!links.some(l=>l.id===candidate.id))return false;
    set({...history(state),links,nextLinkId:state.nextLinkId+1});
    return true;
  },
  removeLink:id=>{
    const state=get();
    if(!state.editing||!state.links.some(l=>l.id===id))return;
    const remaining=state.links.filter(l=>l.id!==id);
    set({...history(state),links:pruneInvalidLinks(remaining,{objects:state.objects,settings:state.settings,links:remaining})});
    if(useLinkModeStore.getState().selectedLink===id)useLinkModeStore.getState().selectLink(null);
  },
  example:()=>{
    if (!get().editing) get().edit();
    get().loadTemplate(SCENE_TEMPLATES[1]);
    get().select(get().objects[0]?.id ?? null);
  },
}));

/**
 * Pedestal GLB props (robot_base / robot_arm_place) register after their GLB loads, i.e. after a template/scene is set:
 * re-seat every robot then. Over a pedestal the arm stands on its *_point height (x/z untouched); elsewhere on the floor.
 * Editing only (Play builds the simulator from the poses at start); not an undo step.
 */
onRobotPedestalsChange(()=>{
  const state=useSceneStore.getState();
  if(!state.editing)return;
  let changed=false;
  const objects=state.objects.map(object=>{
    if(object.kind!=="robot"||(state.settings[object.id]?.robotPedestal??"none")!=="none")return object;
    const elevation=robotMountAt(object.x,object.z,false).elevation||undefined;
    if(elevation===object.elevation)return object;
    changed=true;
    const next={...object,elevation};
    if(elevation===undefined)delete next.elevation;
    return next;
  });
  if(changed)useSceneStore.setState({objects});
});
// Leaving edit (play) exits link mode with its source / selected link / hover preview.
useSceneStore.subscribe((s,p)=>{if(p.editing&&!s.editing)useLinkModeStore.getState().setActive(false);});

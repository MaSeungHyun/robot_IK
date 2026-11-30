import { clickBox, clickEquipment, inspectEquipment, playHover } from "@/viewport/selection/inspectEquipment";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import type { ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { cargoBoxId, sceneOwner } from "@/viewport/scene/sceneOwner";
import { useCargoStore } from "@/stores/useCargoStore";
import { Vector2 } from "three";
import { SelectionOutline } from "@/viewport/selection/SelectionOutline";
import { LINK_ACTIVE_COLOR } from "@/viewport/editor/links/linkPoints";
import { useLinkModeStore } from "@/stores/useLinkModeStore";
import { SceneInstances } from "@/viewport/instancing/SceneInstances";
import { selectedIds, useSceneStore } from "@/stores/useSceneStore";
import { InstanceContext } from "@/viewport/instancing/useInstanceModel";
import { INSTANCE_SYNC_PRIORITY } from "@/constants/viewport";
import { profileEnd, profileStart } from "@/lib/profiler/frameProfiler";
function InstanceRenderer({instances}:{instances:SceneInstances}){
  const outline=useMemo(()=>{const next=new SelectionOutline();next.order=1;return next;},[]),resolution=useMemo(()=>new Vector2(),[]);
  // Orange outline on equipment linked to the selection; re-derived from scene.links every frame so it follows link edits live.
  const linkedOutline=useMemo(()=>new SelectionOutline(LINK_ACTIVE_COLOR),[]);
  useEffect(()=>{outline.attach();linkedOutline.attach();return()=>{outline.dispose();linkedOutline.dispose();};},[outline,linkedOutline]);
  // Only synchronize the selection here. The visible silhouette is composited in the EffectComposer pass / WebGPUFrame.
  useFrame(state=>{const t0=profileStart();instances.sync();profileEnd("instances",t0);const t1=profileStart();const box=useCargoStore.getState().selectedBoxId;const scene=useSceneStore.getState();const ids=box?[box]:selectedIds(scene).filter(id=>!id.startsWith("floor-"));resolution.set(state.size.width, state.size.height);outline.sync(instances,ids,resolution);linkedOutline.sync(instances,box?[]:linkOutlineIds(scene,ids),resolution);profileEnd("outline",t1);},INSTANCE_SYNC_PRIORITY);
  return <><primitive object={instances.root} dispose={null} {...playHover} onClick={(event:ThreeEvent<MouseEvent>)=>{
    const owner=event.object.userData.instanceOwners?.[event.instanceId??-1]??null,box=cargoBoxId(owner);
    if(box){clickBox(event,box);return;}
    const id=sceneOwner(owner);
    // Edit mode: select (not while placing); Play mode: open Details. Resolves instanceId to the owner.
    if(id)clickEquipment(event,id);
  }} onDoubleClick={(event:ThreeEvent<MouseEvent>)=>{
    const id=sceneOwner(event.object.userData.instanceOwners?.[event.instanceId??-1]??null);
    if(id)inspectEquipment(event,id);
  }}/></>;
}
/**
 * Orange (LINK_ACTIVE_COLOR) outline set, live every frame, but only while Link Mode is on
 * (`scene.editing && mode.active`). Outside Link Mode the selection keeps its sky-blue outline only.
 * In Link Mode: equipment linked to the selection, the picked source, everything already linked to
 * it, the valid target under the pointer, and the selected link's ends.
 */
function linkOutlineIds(scene:{links:readonly {id:string;from:string;to:string}[];editing:boolean},ids:readonly string[]):string[]{
  const mode=useLinkModeStore.getState();
  if(!(scene.editing&&mode.active))return [];
  const out=new Set(linkedIds(scene.links,ids));
  if(mode.source){out.add(mode.source);for(const id of linkedIds(scene.links,[mode.source]))out.add(id);}
  if(mode.hover)out.add(mode.hover);
  const link=mode.selectedLink?scene.links.find(l=>l.id===mode.selectedLink):undefined;
  if(link){out.add(link.from);out.add(link.to);}
  for(const id of ids)out.delete(id);
  return [...out].sort();
}
/** Ids linked (either direction) to any of `ids`, excluding `ids` themselves; sorted so the outline key is stable. */
function linkedIds(links:readonly {from:string;to:string}[],ids:readonly string[]):string[]{
  if(!ids.length||!links.length)return [];
  const selected=new Set(ids),linked=new Set<string>();
  for(const link of links){
    if(selected.has(link.from)&&!selected.has(link.to))linked.add(link.to);
    else if(selected.has(link.to)&&!selected.has(link.from))linked.add(link.from);
  }
  return [...linked].sort();
}
export default function InstancedScene({children}:{children:ReactNode}){
  const instances=useMemo(()=>new SceneInstances(),[]);
  useEffect(()=>()=>instances.dispose(),[instances]);
  return <InstanceContext.Provider value={instances}>{children}<InstanceRenderer instances={instances}/></InstanceContext.Provider>;
}

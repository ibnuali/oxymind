import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useMe } from '@/lib/queries';
import type { EditorStoreApi } from '../store';
import { buildAutosavePayload } from './autosavePayload';
import { draftRepository } from './draftRepository';
import { createSaveController, type SaveController, type SaveStatus } from './saveController';
export type SaveState=SaveStatus['remote'];
// A fresh mount owns a fresh draft key, including when a browser duplicates a tab.
export function useAutosave({store,mapId,initialVersion,onError}:{store:EditorStoreApi;mapId:string;initialVersion:number;onError?:(message:string)=>void}){
 const me=useMe();const [tabId]=useState(()=>crypto.randomUUID());
 const [status,setStatus]=useState<SaveStatus>({remote:'idle',local:'saved',version:initialVersion,conflictVersion:null});
 const controller=useRef<SaveController|null>(null);const error=useRef(onError);error.current=onError;
 useEffect(()=>{
  if(!me.data)return;
  const c=createSaveController({repository:draftRepository,key:{userId:me.data.id,mapId,tabId},initialVersion,
   save:(doc,version)=>api.maps.update(mapId,buildAutosavePayload(doc,version)),
   onState:s=>{setStatus(s);if(s.remote==='error')error.current?.('Server save failed. Your local draft is retained when local storage is available.');}});
  controller.current=c;
  const unsubscribe=store.subscribe((s,p)=>{if(s.doc!==p.doc)c.changed(s.doc);});
  const flush=()=>{void c.flush();};const online=()=>c.retry();const visibility=()=>{if(document.visibilityState==='hidden')flush();};
  window.addEventListener('online',online);window.addEventListener('pagehide',flush);document.addEventListener('visibilitychange',visibility);
  return ()=>{unsubscribe();window.removeEventListener('online',online);window.removeEventListener('pagehide',flush);document.removeEventListener('visibilitychange',visibility);void c.dispose();controller.current=null;};
 },[store,mapId,initialVersion,me.data?.id,tabId]);
 return {state:status.remote,conflictVersion:status.conflictVersion,status,controller,
  async reloadLatest(){const c=controller.current;if(!c)return;c.pause();await c.settle();const {map}=await api.maps.get(mapId);store.getState().replaceDoc(map.doc);c.resetBase(map.doc,map.version);c.resume();},
  async overwrite(){if(status.conflictVersion!==null)await controller.current?.overwrite(store.getState().doc,status.conflictVersion);},
  saveNow:()=>controller.current?.flush(),
 };
}

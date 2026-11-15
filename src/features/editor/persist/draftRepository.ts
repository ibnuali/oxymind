import type { Doc } from '@shared/doc';
export type DraftKey = { userId:string; mapId:string; tabId:string };
export type LocalDraft = DraftKey & {revision:number; baseVersion:number; doc:Doc; updatedAt:number};
export interface DraftRepository {
 put(draft:LocalDraft):Promise<void>;
 list(userId:string,mapId?:string):Promise<LocalDraft[]>;
 acknowledge(key:DraftKey,sentRevision:number,newBaseVersion:number):Promise<void>;
 remove(key:DraftKey):Promise<void>;
 clearUser(userId:string):Promise<void>;
}
export function createDraftRepository(name='oxymind-drafts'):DraftRepository {
 let db:Promise<IDBDatabase>|undefined;
 const open=()=>db??=(new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open(name,1);
  r.onupgradeneeded=()=>r.result.createObjectStore('drafts',{keyPath:['userId','mapId','tabId']});
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>{db=undefined;reject(r.error);};
  r.onblocked=()=>{db=undefined;reject(new Error('Local draft storage is blocked by another tab'));};
 }));
 // The queue also orders callers while the database is still opening.
 let queue=Promise.resolve();
 function transaction<T>(mode:IDBTransactionMode,work:(s:IDBObjectStore,set:(v:T)=>void)=>void):Promise<T>{
  const result=queue.then(async()=>{const database=await open();return new Promise<T>((resolve,reject)=>{
   const tx=database.transaction('drafts',mode);let value:T;
   tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(tx.error??new Error('Local draft transaction aborted'));tx.onerror=()=>{};
   try{work(tx.objectStore('drafts'),v=>{value=v;});}catch(e){tx.abort();reject(e);}
  });}); queue=result.then(()=>{},()=>{});return result;
 }
 const id=(k:DraftKey)=>[k.userId,k.mapId,k.tabId];
 return {
  put:d=>transaction<void>('readwrite',s=>{const r=s.get(id(d));r.onsuccess=()=>{if(!r.result||r.result.revision<=d.revision)s.put(d);};}),
  list:(u,m)=>transaction<LocalDraft[]>('readonly',(s,set)=>{const r=s.getAll();r.onsuccess=()=>set((r.result as LocalDraft[]).filter(d=>d.userId===u&&(m===undefined||d.mapId===m)).sort((a,b)=>b.updatedAt-a.updatedAt));}),
  acknowledge:(k,revision,version)=>transaction<void>('readwrite',s=>{const r=s.get(id(k));r.onsuccess=()=>{const d=r.result as LocalDraft|undefined;if(!d)return;if(d.revision===revision)s.delete(id(k));else if(d.revision>revision)s.put({...d,baseVersion:version});};}),
  remove:k=>transaction<void>('readwrite',s=>{s.delete(id(k));}),
  clearUser:u=>transaction<void>('readwrite',s=>{const r=s.openCursor();r.onsuccess=()=>{const c=r.result;if(c){if(c.value.userId===u)c.delete();c.continue();}};}),
 };
}
export const draftRepository=createDraftRepository();

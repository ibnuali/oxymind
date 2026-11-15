// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {createEditorStore} from '@/features/editor/store';
import {dropTopic} from '@/features/editor/actions';
import {createTopic,type Doc} from '@shared/doc';
import {TopicMoveControls} from '@/features/editor/mobile/TopicMoveControls';
import {createElement as h} from 'react';
import {render,fireEvent,screen,cleanup} from '@testing-library/react';
it('explicit move confirms once, rejects root/self/descendant, one Undo restores exact doc',()=>{
 const doc:Doc={schemaVersion:1,id:'d',title:'T',themeId:'violet',sheets:[{id:'s',title:'S',layout:'unbalanced',root:createTopic('Root',{id:'r'},[createTopic('A',{id:'a'},[createTopic('Child',{id:'c'})]),createTopic('B',{id:'b'})]),relationships:[],summaries:[],boundaries:[]}]};
 const store=createEditorStore(doc);expect(dropTopic(store,'r','b','inside')).toBe(false);expect(dropTopic(store,'a','a','inside')).toBe(false);expect(dropTopic(store,'a','c','inside')).toBe(false);
 render(h(TopicMoveControls,{store,sourceId:'a',targetId:'b',onCancel:()=>{},onDone:()=>{}}));fireEvent.click(screen.getByRole('button',{name:'Move here'}));expect(store.getState().past).toHaveLength(1);store.getState().undo();expect(store.getState().doc).toEqual(doc);cleanup();
});

import {afterEach,beforeEach,vi} from 'vitest';
import {MindMapCanvas} from '@/features/editor/canvas/MindMapCanvas';
import {EditorStoreProvider} from '@/features/editor/EditorStoreProvider';
import {getTheme} from '@shared/themes';
import {computeLayout} from '@shared/layout';
class TestPointerEvent extends MouseEvent {pointerId:number;pointerType:string;constructor(type:string,init:PointerEventInit={}){super(type,init);this.pointerId=init.pointerId??1;this.pointerType=init.pointerType??'mouse';}}
beforeEach(()=>{
 vi.stubGlobal('PointerEvent',TestPointerEvent);
 vi.stubGlobal('ResizeObserver',class{observe(){}unobserve(){}disconnect(){}});
 HTMLElement.prototype.setPointerCapture=vi.fn();HTMLElement.prototype.hasPointerCapture=()=>false;HTMLElement.prototype.releasePointerCapture=vi.fn();
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function canvas(readOnly=false){
 const doc:Doc={schemaVersion:1,id:'d',title:'T',themeId:'violet',sheets:[{id:'s',title:'S',layout:'unbalanced',root:createTopic('Root',{id:'r'},[createTopic('A',{id:'a'}),createTopic('B',{id:'b'})]),relationships:[],summaries:[],boundaries:[]}]};
 const store=createEditorStore(doc),sheet=doc.sheets[0]!,layout=computeLayout(sheet,new Map(),'unbalanced');
 const view=render(h(EditorStoreProvider,{store,children:h(MindMapCanvas,{sheet,theme:getTheme(doc.themeId),readOnly})}));
 const surface=screen.getByRole('application'),a=view.container.querySelector<HTMLElement>('[data-topic-id="a"]')!,b=view.container.querySelector<HTMLElement>('[data-topic-id="b"]')!;
 const point=(id:string)=>{const n=layout.nodes.get(id)!;return {clientX:(n.x+n.w/2)*.75,clientY:(n.y+n.h/2)*.75};};
 return {store,surface,a,b,point,doc,...view};
}
it.each([false,true])('node-origin touch pans without tree/history/selection writes, readOnly %s',readOnly=>{
 const {store,surface,a,doc}=canvas(readOnly);
 fireEvent.pointerDown(a,{pointerType:'touch',pointerId:1,clientX:20,clientY:20});fireEvent.pointerMove(surface,{pointerType:'touch',pointerId:1,clientX:60,clientY:20});fireEvent.pointerUp(surface,{pointerType:'touch',pointerId:1,clientX:60,clientY:20});
 expect(store.getState().doc).toBe(doc);expect(store.getState().past).toEqual([]);expect(store.getState().selectedIds).toEqual([]);
});
it('pinch and cancel never select or edit, then fresh tap selects once',()=>{
 const {store,surface,a,point}=canvas();
 fireEvent.pointerDown(a,{pointerType:'touch',pointerId:1,...point('a')});fireEvent.pointerDown(a,{pointerType:'touch',pointerId:2,...point('b')});fireEvent.pointerMove(surface,{pointerType:'touch',pointerId:2,clientX:900,clientY:20});fireEvent.pointerCancel(surface,{pointerType:'touch',pointerId:2});fireEvent.pointerUp(surface,{pointerType:'touch',pointerId:1,...point('a')});
 expect(store.getState().selectedIds).toEqual([]);expect(store.getState().editingId).toBeNull();expect(store.getState().past).toEqual([]);
});
it.each(['pointercancel','lostpointercapture','unmount'])('mouse candidate %s does not finish drop',kind=>{
 const {store,a,point,doc,unmount}=canvas();fireEvent.pointerDown(a,{pointerId:1,button:0,...point('a')});fireEvent.pointerMove(window,{pointerId:1,...point('b')});
 if(kind==='unmount')unmount();else fireEvent(window,new TestPointerEvent(kind,{pointerId:1}));
 fireEvent.pointerUp(window,{pointerId:1,...point('b')});expect(store.getState().doc).toBe(doc);expect(store.getState().past).toEqual([]);
});

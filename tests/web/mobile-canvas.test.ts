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

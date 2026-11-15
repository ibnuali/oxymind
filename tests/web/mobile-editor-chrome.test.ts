// @vitest-environment jsdom
import { afterEach,expect,it,vi } from 'vitest';
import {createElement as h} from 'react';
import {render,cleanup,screen,fireEvent} from '@testing-library/react';
import {MobileEditorToolbar} from '@/features/editor/mobile/MobileEditorToolbar';
afterEach(cleanup);
it('requires one selection and guards root sibling',()=>{
 const add=vi.fn();const props={selectedIds:[],isRoot:false,onAddChild:add,onAddSibling:vi.fn(),onEdit:vi.fn(),onMore:vi.fn()};
 const {rerender}=render(h(MobileEditorToolbar,props));expect(screen.queryByRole('button',{name:'Add child'})).toBeNull();
 rerender(h(MobileEditorToolbar,{...props,selectedIds:['root'],isRoot:true}));
 expect((screen.getByRole('button',{name:'Add sibling'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Add child'}));expect(add).toHaveBeenCalledTimes(1);
});

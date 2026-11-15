// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { render,cleanup,screen,fireEvent } from '@testing-library/react';
import { WorkspaceFilters } from '@/features/workspace/WorkspaceFilters';
afterEach(cleanup);
it('keeps one filter draft and applies all values once',()=>{
 const change=vi.fn();render(h(WorkspaceFilters,{value:{q:'',sort:'recent',tagIds:[],folderId:undefined,layout:'grid'},folders:[],tags:[],onChange:change}));
 fireEvent.change(screen.getByLabelText('Search maps'),{target:{value:'Draft'}});
 expect(change).toHaveBeenLastCalledWith(expect.objectContaining({q:'Draft',layout:'grid'}));
});

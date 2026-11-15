// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {createElement as h} from 'react';
import {render,cleanup,screen,fireEvent} from '@testing-library/react';
import {BottomBar} from '@/features/editor/bottom/BottomBar';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('read-only bar exposes 50 sheets and zoom without edit actions',()=>{
 vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
 const choose=vi.fn(),fit=vi.fn(),zoom=vi.fn();
 render(h(BottomBar,{sheets:Array.from({length:50},(_,i)=>({id:String(i),title:`Sheet ${i}`})),activeSheetId:'0',zoom:1,outlinerOpen:false,onSelectSheet:choose,onFit:fit,onZoomChange:zoom,onAddSheet:vi.fn(),onToggleOutliner:vi.fn(),readOnly:true}));
 fireEvent.change(screen.getByLabelText('Sheet'),{target:{value:'49'}});expect(choose).toHaveBeenCalledWith('49');
 fireEvent.click(screen.getByRole('button',{name:'Zoom in'}));expect(zoom).toHaveBeenCalledWith(1.2);
 fireEvent.click(screen.getByRole('button',{name:'Fit to screen'}));expect(fit).toHaveBeenCalledTimes(1);
 expect(screen.queryByRole('button',{name:'Add sheet'})).toBeNull();
});

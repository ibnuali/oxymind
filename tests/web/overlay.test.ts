// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { Overlay, isModalOverlayActive } from '@/components/ui/overlay';
afterEach(cleanup);
it('only top overlay closes and restores background state', () => {
 const a=vi.fn(),b=vi.fn(); document.body.style.overflow='auto';
 const {unmount}=render(h('div',null,h(Overlay,{open:true,title:'One',onClose:a},h('button',null,'First')),h(Overlay,{open:true,title:'Two',onClose:b},h('button',null,'Last'))));
 expect(isModalOverlayActive()).toBe(true);
 fireEvent.keyDown(screen.getByRole('dialog',{name:'Two'}),{key:'Escape'});
 expect(b).toHaveBeenCalledTimes(1); expect(a).not.toHaveBeenCalled();
 unmount(); expect(document.body.style.overflow).toBe('auto'); expect(isModalOverlayActive()).toBe(false);
});
it('child pointer down does not dismiss',()=>{
 const close=vi.fn();render(h(Overlay,{open:true,title:'Test',onClose:close},h('input',{'aria-label':'Draft'})));
 fireEvent.pointerDown(screen.getByLabelText('Draft'));expect(close).not.toHaveBeenCalled();
});

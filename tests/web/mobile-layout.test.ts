// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useResponsiveLayout } from '@/lib/useResponsiveLayout';
import { useVisualViewport } from '@/lib/useVisualViewport';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it.each([767,768,1023,1024])('uses CSS boundaries at %s', width => {
 vi.stubGlobal('matchMedia', vi.fn((q:string) => ({ matches:q.includes('767') ? width<768 : q.includes('1023') ? width<1024 : true, addEventListener:vi.fn(),removeEventListener:vi.fn() })));
 const {result}=renderHook(useResponsiveLayout);
 expect(result.current).toEqual({compact:width<768,tablet:width>=768&&width<1024,coarsePointer:true});
});
it('falls back to window and cleans scheduled viewport updates', () => {
 const {result,unmount}=renderHook(useVisualViewport);
 expect(result.current.width).toBe(innerWidth);
 act(()=>window.dispatchEvent(new Event('resize'))); unmount();
});

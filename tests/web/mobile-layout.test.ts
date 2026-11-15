// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { useResponsiveLayout } from "@/lib/useResponsiveLayout";
import { useVisualViewport } from "@/lib/useVisualViewport";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it.each([767, 768, 1023, 1024])("uses CSS boundaries at %s", (width) => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((q: string) => ({
      matches: q.includes("767")
        ? width < 768
        : q.includes("1023")
          ? width < 1024
          : true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  const { result } = renderHook(useResponsiveLayout);
  expect(result.current).toEqual({
    compact: width < 768,
    tablet: width >= 768 && width < 1024,
    coarsePointer: true,
  });
});
it("falls back to window and cleans scheduled viewport updates", () => {
  const { result, unmount } = renderHook(useVisualViewport);
  expect(result.current.width).toBe(innerWidth);
  act(() => window.dispatchEvent(new Event("resize")));
  unmount();
});
it("coalesces visual viewport resize/scroll and removes listeners and pending frame", () => {
  const v = Object.assign(new EventTarget(), {
      width: 390,
      height: 844,
      offsetTop: 12,
      offsetLeft: 0,
    }),
    remove = vi.spyOn(v, "removeEventListener");
  vi.stubGlobal("visualViewport", v);
  let callback: FrameRequestCallback = () => {};
  const request = vi.fn((cb: FrameRequestCallback) => {
      callback = cb;
      return 17;
    }),
    cancel = vi.fn();
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  const { result, unmount } = renderHook(useVisualViewport);
  expect(result.current.offsetTop).toBe(12);
  v.height = 400;
  act(() => {
    v.dispatchEvent(new Event("resize"));
    v.dispatchEvent(new Event("scroll"));
  });
  expect(request).toHaveBeenCalledTimes(1);
  act(() => callback(0));
  expect(result.current.height).toBe(400);
  act(() => v.dispatchEvent(new Event("scroll")));
  unmount();
  expect(cancel).toHaveBeenCalledWith(17);
  expect(remove).toHaveBeenCalledWith("resize", expect.any(Function));
  expect(remove).toHaveBeenCalledWith("scroll", expect.any(Function));
});

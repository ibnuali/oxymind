import { expect, it, vi } from "vitest";
import { createTouchGestureController } from "@/features/editor/canvas/touchGestures";
function setup() {
  let v = { x: 0, y: 0, zoom: 1 };
  const tap = vi.fn();
  const controller = createTouchGestureController({
    getViewport: () => v,
    onViewport: (n) => {
      v = n;
    },
    onTap: tap,
  });
  return { c: controller, tap, v: () => v };
}
const p = (pointerId: number, x: number, y = 0) => ({ pointerId, x, y });
it("uses 8px threshold and never taps after pan", () => {
  const { c, tap, v } = setup();
  c.pointerDown(p(1, 0));
  c.pointerUp(p(1, 7));
  expect(tap).toHaveBeenCalledTimes(1);
  c.pointerDown(p(1, 0));
  c.pointerMove(p(1, 8));
  c.pointerUp(p(1, 8));
  expect(tap).toHaveBeenCalledTimes(1);
  expect(v().x).toBe(8);
});
it("anchors pinch, clamps, rebases 2→1 without a tap", () => {
  const { c, tap, v } = setup();
  c.pointerDown(p(1, 0));
  c.pointerDown(p(2, 100));
  c.pointerMove(p(2, 200));
  expect(v()).toEqual({ x: 0, y: 0, zoom: 2 });
  c.pointerMove(p(2, 1000));
  expect(v().zoom).toBe(4);
  c.pointerUp(p(2, 1000));
  const before = v();
  c.pointerMove(p(1, 10));
  expect(v().x).toBe(before.x + 10);
  c.pointerUp(p(1, 10));
  expect(tap).not.toHaveBeenCalled();
});
it("zero distance, third pointer, cancel and reset remain finite and silent", () => {
  const { c, tap, v } = setup();
  c.pointerDown(p(1, 0));
  c.pointerDown(p(2, 0));
  c.pointerDown(p(3, 20));
  c.pointerMove(p(2, 10));
  expect(Number.isFinite(v().zoom)).toBe(true);
  c.pointerCancel(1);
  c.reset();
  c.pointerUp(p(2, 10));
  expect(tap).not.toHaveBeenCalled();
});
it("clamps at minimum zoom", () => {
  const { c, v } = setup();
  c.pointerDown(p(1, 0));
  c.pointerDown(p(2, 100));
  c.pointerMove(p(2, 1));
  expect(v().zoom).toBe(0.25);
});

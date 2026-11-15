import type { ViewportState } from "./MindMapCanvas";
export interface PointerSample {
  pointerId: number;
  x: number;
  y: number;
}
export function createTouchGestureController(callbacks: {
  getViewport: () => ViewportState;
  onViewport: (v: ViewportState) => void;
  onTap: (p: { x: number; y: number }) => void;
}) {
  const pointers = new Map<number, PointerSample>();
  let origin: PointerSample | undefined,
    base = callbacks.getViewport(),
    tap = false;
  let pair: { x: number; y: number; distance: number } | undefined;
  const geometry = () => {
    const [a, b] = [...pointers.values()];
    return a && b
      ? {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          distance: Math.hypot(b.x - a.x, b.y - a.y),
        }
      : undefined;
  };
  const rebase = () => {
    base = callbacks.getViewport();
    origin = [...pointers.values()][0];
    pair = geometry();
  };
  const move = (sample: PointerSample) => {
    if (!pointers.has(sample.pointerId)) return;
    pointers.set(sample.pointerId, sample);
    if (pointers.size >= 2) {
      tap = false;
      const next = geometry();
      if (!next || !pair) return;
      // A zero separation has no scale; rebase once fingers separate.
      if (pair.distance === 0) {
        rebase();
        return;
      }
      const zoom = Math.min(
        4,
        Math.max(0.25, (base.zoom * next.distance) / pair.distance),
      );
      callbacks.onViewport({
        zoom,
        x: next.x - ((pair.x - base.x) / base.zoom) * zoom,
        y: next.y - ((pair.y - base.y) / base.zoom) * zoom,
      });
    } else if (origin) {
      const dx = sample.x - origin.x,
        dy = sample.y - origin.y;
      if (Math.hypot(dx, dy) >= 8) tap = false;
      if (!tap)
        callbacks.onViewport({ ...base, x: base.x + dx, y: base.y + dy });
    }
  };
  return {
    pointerDown(sample: PointerSample) {
      if (pointers.has(sample.pointerId)) return;
      pointers.set(sample.pointerId, sample);
      tap = pointers.size === 1;
      rebase();
    },
    pointerMove: move,
    pointerUp(sample: PointerSample) {
      if (!pointers.has(sample.pointerId)) return;
      move(sample);
      const shouldTap = tap && pointers.size === 1;
      pointers.delete(sample.pointerId);
      tap = false;
      rebase();
      if (shouldTap) callbacks.onTap({ x: sample.x, y: sample.y });
    },
    pointerCancel(_pointerId: number) {
      pointers.clear();
      tap = false;
      origin = undefined;
      pair = undefined;
    },
    reset() {
      pointers.clear();
      tap = false;
      origin = undefined;
      pair = undefined;
    },
  };
}

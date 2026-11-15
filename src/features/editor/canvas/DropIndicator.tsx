import type { LayoutResult } from "@shared/layout";
import type { Theme } from "@shared/themes";
import type { DropTarget } from "./hitTest";

export function DropIndicator({
  layout,
  theme,
  target,
}: {
  layout: LayoutResult;
  theme: Theme;
  target: DropTarget | null;
}) {
  if (!target) return null;

  const node = layout.nodes.get(target.targetId);
  if (!node) return null;

  if (target.zone === "inside") {
    return (
      <div
        className="pointer-events-none absolute z-10 rounded-lg border-2 border-dashed"
        style={{
          left: node.x - 5,
          top: node.y - 5,
          width: node.w + 10,
          height: node.h + 10,
          borderColor: theme.selection,
          background: "rgba(59, 130, 246, 0.07)",
        }}
      />
    );
  }

  const top = target.zone === "before" ? node.y - 6 : node.y + node.h + 4;

  return (
    <div
      className="pointer-events-none absolute z-10 h-0.5 rounded-full"
      style={{
        left: node.x,
        top,
        width: node.w,
        background: theme.selection,
      }}
    />
  );
}

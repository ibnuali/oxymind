import { memo, type PointerEvent as ReactPointerEvent } from "react";
import type { LayoutNode, LayoutResult, Size } from "@shared/layout";
import type { Theme } from "@shared/themes";
import { TopicNode } from "./TopicNode";

export interface NodeLayerProps {
  layout: LayoutResult;
  theme: Theme;
  selectedIds: string[];
  editingId: string | null;
  draggingId: string | null;
  imageBasePath?: string;
  visibleIds?: Set<string> | null;
  onMeasure: (id: string, size: Size) => void;
  onNodePointerDown?: (
    event: ReactPointerEvent<HTMLDivElement>,
    node: LayoutNode,
  ) => void;
  onNodeDoubleClick?: (node: LayoutNode) => void;
  onToggleCollapse?: (node: LayoutNode) => void;
}

export const NodeLayer = memo(function NodeLayer({
  layout,
  theme,
  selectedIds,
  editingId,
  draggingId,
  imageBasePath,
  visibleIds,
  onMeasure,
  onNodePointerDown,
  onNodeDoubleClick,
  onToggleCollapse,
}: NodeLayerProps) {
  const interactive = Boolean(onNodePointerDown);
  const focusId = selectedIds[0] ?? layout.rootId;
  const nodes = visibleIds
    ? layout.order.filter((node) => visibleIds.has(node.id))
    : layout.order;

  return (
    <div
      role="tree"
      aria-label="Mind map topics"
      className="absolute inset-0"
    >
      {nodes.map((node) => (
        <TopicNode
          key={node.id}
          node={node}
          theme={theme}
          selected={selectedIds.includes(node.id)}
          hidden={editingId === node.id}
          dragging={draggingId === node.id}
          tabbable={interactive && node.id === focusId}
          imageBasePath={imageBasePath}
          onMeasure={onMeasure}
          onPointerDown={onNodePointerDown}
          onDoubleClick={onNodeDoubleClick}
          onToggleCollapse={onToggleCollapse}
        />
      ))}
    </div>
  );
});

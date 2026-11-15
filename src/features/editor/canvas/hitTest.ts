import type { LayoutNode } from "@shared/layout";
import { isDescendant } from "@shared/tree";
import type { Topic } from "@shared/doc";

export type DropZone = "before" | "inside" | "after";

export interface DropTarget {
  targetId: string;
  zone: DropZone;
}

export interface Point {
  x: number;
  y: number;
}

export function pointInNode(point: Point, node: LayoutNode): boolean {
  return (
    point.x >= node.x &&
    point.x <= node.x + node.w &&
    point.y >= node.y &&
    point.y <= node.y + node.h
  );
}

export function dropZoneAt(node: LayoutNode, point: Point): DropZone {
  if (node.depth === 0) return "inside";

  const relativeY = (point.y - node.y) / node.h;
  if (relativeY < 0.28) return "before";
  if (relativeY > 0.72) return "after";
  return "inside";
}

export function findDropTarget(
  nodes: LayoutNode[],
  point: Point,
  draggedId: string,
  draggedTopic: Topic,
): DropTarget | null {
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    const node = nodes[index];
    if (!node || node.id === draggedId) continue;
    if (!pointInNode(point, node)) continue;
    if (isDescendant(draggedTopic, node.id)) continue;

    return { targetId: node.id, zone: dropZoneAt(node, point) };
  }

  return null;
}

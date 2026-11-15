import { describe, expect, it } from "vitest";
import { createTopic, type Topic } from "@shared/doc";
import type { LayoutNode } from "@shared/layout";
import {
  dropZoneAt,
  findDropTarget,
  pointInNode,
} from "@/features/editor/canvas/hitTest";

function layoutNode(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  depth = 1,
  topic?: Topic,
): LayoutNode {
  return {
    id,
    topic: topic ?? createTopic(id, { id }),
    parentId: depth === 0 ? undefined : "root",
    depth,
    side: "right",
    x,
    y,
    w,
    h,
  };
}

describe("pointInNode", () => {
  const node = layoutNode("a", 10, 20, 100, 40);

  it("detects points inside and outside the rectangle", () => {
    expect(pointInNode({ x: 10, y: 20 }, node)).toBe(true);
    expect(pointInNode({ x: 110, y: 60 }, node)).toBe(true);
    expect(pointInNode({ x: 9, y: 20 }, node)).toBe(false);
    expect(pointInNode({ x: 10, y: 61 }, node)).toBe(false);
  });
});

describe("dropZoneAt", () => {
  const node = layoutNode("a", 0, 0, 100, 100);

  it("splits the node into before, inside, and after zones", () => {
    expect(dropZoneAt(node, { x: 50, y: 10 })).toBe("before");
    expect(dropZoneAt(node, { x: 50, y: 50 })).toBe("inside");
    expect(dropZoneAt(node, { x: 50, y: 90 })).toBe("after");
  });

  it("always uses the inside zone for the root", () => {
    const root = layoutNode("root", 0, 0, 100, 100, 0);
    expect(dropZoneAt(root, { x: 50, y: 10 })).toBe("inside");
  });
});

describe("findDropTarget", () => {
  const root = layoutNode("root", 0, 0, 160, 40, 0);
  const parent = layoutNode("parent", 200, 0, 100, 40);
  const child = layoutNode("child", 200, 60, 100, 40);
  const nodes = [root, parent, child];

  it("finds the node under the pointer", () => {
    const dragged = createTopic("dragged", { id: "dragged" });
    expect(
      findDropTarget(nodes, { x: 220, y: 5 }, "dragged", dragged),
    ).toEqual({ targetId: "parent", zone: "before" });

    expect(
      findDropTarget(nodes, { x: 220, y: 80 }, "dragged", dragged),
    ).toEqual({ targetId: "child", zone: "inside" });
  });

  it("ignores the dragged node and its descendants", () => {
    const draggedParent = createTopic(
      "dragged",
      { id: "dragged" },
      [createTopic("descendant", { id: "child" })],
    );

    expect(
      findDropTarget(nodes, { x: 220, y: 80 }, "dragged", draggedParent),
    ).toBeNull();
  });

  it("returns null when the pointer is outside every node", () => {
    const dragged = createTopic("dragged", { id: "dragged" });
    expect(
      findDropTarget(nodes, { x: 500, y: 500 }, "dragged", dragged),
    ).toBeNull();
  });
});

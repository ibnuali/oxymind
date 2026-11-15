import { describe, expect, it } from "vitest";
import { createTopic, type LayoutMode, type Sheet, type Topic } from "@shared/doc";
import {
  ORG_V_GAP,
  PADDING,
  computeLayout,
  type Size,
} from "@shared/layout";
import { walk } from "@shared/tree";

function node(id: string, children: Topic[] = []): Topic {
  return createTopic(id, { id }, children);
}

function makeSheet(root: Topic, layout: LayoutMode = "unbalanced"): Sheet {
  return {
    id: "sheet",
    title: "Test",
    layout,
    root,
    relationships: [],
    summaries: [],
    boundaries: [],
  };
}

function sizesFor(
  root: Topic,
  size: Size = { w: 100, h: 30 },
  rootSize: Size = { w: 160, h: 40 },
): Map<string, Size> {
  const sizes = new Map<string, Size>();
  walk(root, (topic, depth) => {
    sizes.set(topic.id, depth === 0 ? rootSize : size);
  });
  return sizes;
}

describe("computeLayout — unbalanced", () => {
  it("places the root on the left and children to the right", () => {
    const root = node("root", [node("a"), node("b"), node("c")]);
    const layout = computeLayout(makeSheet(root), sizesFor(root));
    const rootNode = layout.nodes.get("root")!;

    expect(rootNode.x).toBe(PADDING);
    expect(rootNode.y).toBe(PADDING + (110 - 40) / 2);

    for (const id of ["a", "b", "c"]) {
      const child = layout.nodes.get(id)!;
      expect(child.x).toBe(rootNode.x + rootNode.w + 48);
      expect(child.parentId).toBe("root");
    }
  });

  it("stacks siblings without overlap", () => {
    const root = node("root", [node("a"), node("b"), node("c")]);
    const layout = computeLayout(makeSheet(root), sizesFor(root));
    const children = ["a", "b", "c"].map((id) => layout.nodes.get(id)!);

    for (let index = 1; index < children.length; index += 1) {
      const previous = children[index - 1]!;
      const current = children[index]!;
      expect(current.y).toBeGreaterThanOrEqual(previous.y + previous.h);
    }
  });

  it("centers a parent against its children", () => {
    const root = node("root", [node("a", [node("a1"), node("a2")])]);
    const layout = computeLayout(makeSheet(root), sizesFor(root));
    const parent = layout.nodes.get("a")!;
    const first = layout.nodes.get("a1")!;
    const second = layout.nodes.get("a2")!;

    expect(parent.y + parent.h / 2).toBeCloseTo(
      (first.y + second.y + second.h) / 2,
      5,
    );
  });

  it("hides collapsed subtrees", () => {
    const child = node("a", [node("a1")]);
    child.collapsed = true;
    const root = node("root", [child]);
    const layout = computeLayout(makeSheet(root), sizesFor(root));

    expect(layout.nodes.has("a")).toBe(true);
    expect(layout.nodes.has("a1")).toBe(false);
    expect(layout.edges).toHaveLength(1);
  });

  it("wraps the layout with padding", () => {
    const root = node("root", [node("a"), node("b")]);
    const layout = computeLayout(makeSheet(root), sizesFor(root));

    expect(layout.bounds.x).toBe(0);
    expect(layout.bounds.y).toBe(0);
    expect(layout.bounds.w).toBeGreaterThan(PADDING * 2);
    expect(layout.bounds.h).toBeGreaterThan(PADDING * 2);
  });
});

describe("computeLayout — balanced", () => {
  it("honours explicit sides", () => {
    const left = node("left");
    left.side = "left";
    const right = node("right");
    right.side = "right";
    const root = node("root", [left, right]);
    const layout = computeLayout(makeSheet(root, "balanced"), sizesFor(root));
    const rootNode = layout.nodes.get("root")!;

    const leftNode = layout.nodes.get("left")!;
    const rightNode = layout.nodes.get("right")!;

    expect(leftNode.x + leftNode.w).toBeLessThan(rootNode.x);
    expect(rightNode.x).toBeGreaterThan(rootNode.x + rootNode.w);
    expect(leftNode.y).toBeCloseTo(rightNode.y, 5);
  });

  it("balances unspecified children across both sides", () => {
    const root = node("root", [node("a"), node("b"), node("c"), node("d")]);
    const layout = computeLayout(makeSheet(root, "balanced"), sizesFor(root));
    const rootNode = layout.nodes.get("root")!;

    const leftCount = ["a", "b", "c", "d"].filter(
      (id) => layout.nodes.get(id)!.x < rootNode.x,
    ).length;

    expect(leftCount).toBe(2);
  });
});

describe("computeLayout — org", () => {
  it("places children below the root", () => {
    const root = node("root", [node("a"), node("b")]);
    const layout = computeLayout(makeSheet(root, "org"), sizesFor(root));
    const rootNode = layout.nodes.get("root")!;

    for (const id of ["a", "b"]) {
      const child = layout.nodes.get(id)!;
      expect(child.y).toBe(rootNode.y + rootNode.h + ORG_V_GAP);
    }

    const first = layout.nodes.get("a")!;
    const second = layout.nodes.get("b")!;
    expect(second.x).toBeGreaterThan(first.x + first.w);
  });
});

import { describe, expect, it } from "vitest";
import { createTopic, type Sheet, type Topic } from "@shared/doc";
import {
  buildConnectorGroups,
  buildRelationshipGeometry,
  buildSummaryGeometry,
} from "@shared/geometry";
import { TRUNK_OFFSET, computeLayout, type Size } from "@shared/layout";
import { walk } from "@shared/tree";

function node(id: string, children: Topic[] = []): Topic {
  return createTopic(id, { id }, children);
}

function sheetOf(root: Topic): Sheet {
  return {
    id: "sheet",
    title: "Test",
    layout: "unbalanced",
    root,
    relationships: [],
    summaries: [],
    boundaries: [],
  };
}

function sizesFor(root: Topic): Map<string, Size> {
  const sizes = new Map<string, Size>();
  walk(root, (topic, depth) => {
    sizes.set(topic.id, depth === 0 ? { w: 160, h: 40 } : { w: 100, h: 30 });
  });
  return sizes;
}

describe("buildConnectorGroups", () => {
  it("creates a stem, a trunk, and a branch per child", () => {
    const root = node("root", [node("a"), node("b")]);
    const layout = computeLayout(sheetOf(root), sizesFor(root));
    const groups = buildConnectorGroups(layout);

    expect(groups).toHaveLength(1);
    const group = groups[0]!;
    expect(group.branches).toHaveLength(2);
    expect(group.stemD).toBeDefined();
    expect(group.trunkD).toBeDefined();

    const rootNode = layout.nodes.get("root")!;
    const trunkX = rootNode.x + rootNode.w + TRUNK_OFFSET;

    for (const branch of group.branches) {
      const child = layout.nodes.get(branch.childId)!;
      expect(branch.end.x).toBe(child.x);
      expect(branch.start.x).toBe(trunkX);
      expect(branch.d).toContain("C");
    }
  });

  it("uses a direct curve when a parent has one child", () => {
    const root = node("root", [node("only")]);
    const layout = computeLayout(sheetOf(root), sizesFor(root));
    const group = buildConnectorGroups(layout)[0]!;

    expect(group.stemD).toBeUndefined();
    expect(group.trunkD).toBeUndefined();
    expect(group.branches).toHaveLength(1);
    expect(group.branches[0]?.start.x).toBe(
      layout.nodes.get("root")!.x + layout.nodes.get("root")!.w,
    );
  });

  it("mirrors branches on the left side", () => {
    const left = node("left");
    left.side = "left";
    const root = node("root", [left]);
    const sheet = { ...sheetOf(root), layout: "balanced" as const };
    const layout = computeLayout(sheet, sizesFor(root));
    const group = buildConnectorGroups(layout).find((item) => item.side === "left")!;
    const child = layout.nodes.get("left")!;

    expect(group.branches[0]?.end.x).toBe(child.x + child.w);
    expect(group.branches[0]?.start.x).toBeGreaterThan(child.x + child.w);
  });
});

describe("buildSummaryGeometry", () => {
  it("brackets the given children and positions a label", () => {
    const root = node("root", [node("a"), node("b")]);
    const sheet: Sheet = {
      ...sheetOf(root),
      summaries: [
        {
          id: "summary",
          parentTopicId: "root",
          childIds: ["a", "b"],
          text: "Summary",
        },
      ],
    };
    const layout = computeLayout(sheet, sizesFor(root));
    const summaries = buildSummaryGeometry(sheet, layout);

    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.bracketD).toContain("M");
    expect(summaries[0]?.label.x).toBeGreaterThan(
      layout.nodes.get("b")!.x + layout.nodes.get("b")!.w,
    );
  });
});

describe("buildRelationshipGeometry", () => {
  it("curves from one topic to another with a label position", () => {
    const root = node("root", [node("a"), node("b")]);
    const sheet: Sheet = {
      ...sheetOf(root),
      relationships: [
        { id: "rel", fromTopicId: "a", toTopicId: "b", label: "Relation" },
      ],
    };
    const layout = computeLayout(sheet, sizesFor(root));
    const relationships = buildRelationshipGeometry(sheet, layout);

    expect(relationships).toHaveLength(1);
    expect(relationships[0]?.d).toContain("C");
    expect(relationships[0]?.labelPosition.x).toBeGreaterThan(0);
  });
});

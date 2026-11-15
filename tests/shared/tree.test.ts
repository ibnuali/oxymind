import { describe, expect, it } from "vitest";
import { createTopic, type Topic } from "@shared/doc";
import {
  cloneSubtree,
  collectIds,
  findLocation,
  findParent,
  findTopic,
  insertChild,
  insertSibling,
  isDescendant,
  moveTopic,
  removeTopic,
} from "@shared/tree";

function node(id: string, children: Topic[] = []): Topic {
  return createTopic(id, { id }, children);
}

function fixture(): Topic {
  return node("root", [
    node("a", [node("a1"), node("a2")]),
    node("b"),
  ]);
}

describe("tree queries", () => {
  it("finds topics and their parents", () => {
    const root = fixture();

    expect(findTopic(root, "a1")?.text).toBe("a1");
    expect(findParent(root, "a1")?.id).toBe("a");
    expect(findLocation(root, "a2")?.index).toBe(1);
    expect(findParent(root, "root")).toBeUndefined();
    expect(findTopic(root, "missing")).toBeUndefined();
  });

  it("collects ids in pre-order", () => {
    expect(collectIds(fixture())).toEqual([
      "root",
      "a",
      "a1",
      "a2",
      "b",
    ]);
  });
});

describe("tree mutations", () => {
  it("inserts children at an index", () => {
    const root = fixture();
    const child = node("inserted");

    insertChild(root.children[0]!, child, 1);

    expect(root.children[0]?.children.map((item) => item.id)).toEqual([
      "a1",
      "inserted",
      "a2",
    ]);
  });

  it("inserts a sibling after the target", () => {
    const root = fixture();
    const inserted = insertSibling(root, "a1", node("new-sibling"));

    expect(inserted?.parent?.id).toBe("a");
    expect(root.children[0]?.children.map((item) => item.id)).toEqual([
      "a1",
      "new-sibling",
      "a2",
    ]);
    expect(insertSibling(root, "root", node("nope"))).toBeUndefined();
  });

  it("removes a topic together with its subtree", () => {
    const root = fixture();
    const removed = removeTopic(root, "a");

    expect(removed?.id).toBe("a");
    expect(removed?.children).toHaveLength(2);
    expect(findTopic(root, "a1")).toBeUndefined();
    expect(root.children.map((item) => item.id)).toEqual(["b"]);
    expect(removeTopic(root, "root")).toBeUndefined();
  });

  it("moves topics without allowing cycles", () => {
    const root = fixture();

    expect(moveTopic(root, "b", "a")).toBe(true);
    expect(findParent(root, "b")?.id).toBe("a");

    expect(moveTopic(root, "a", "a1")).toBe(false);
    expect(moveTopic(root, "a1", "a")).toBe(true);
    expect(moveTopic(root, "a1", "a1")).toBe(false);
    expect(moveTopic(root, "root", "a")).toBe(false);
    expect(moveTopic(root, "missing", "a")).toBe(false);
  });

  it("detects descendants", () => {
    const root = fixture();

    expect(isDescendant(root, "a")).toBe(true);
    expect(isDescendant(root, "a1")).toBe(true);
    expect(isDescendant(root, "root")).toBe(false);
    expect(isDescendant(root, "b")).toBe(true);
  });
});

describe("cloneSubtree", () => {
  it("deep-clones with fresh ids and copied style data", () => {
    const source: Topic = createTopic(
      "root",
      {
        id: "root",
        style: { fill: "#fff" },
        markers: [{ group: "tag", value: "violet" }],
      },
      [createTopic("child", { id: "child" })],
    );

    let counter = 0;
    const cloned = cloneSubtree(source, (prefix) => `${prefix}-${counter++}`);

    expect(cloned.id).not.toBe(source.id);
    expect(cloned.children[0]?.id).not.toBe(source.children[0]?.id);
    expect(cloned.style).toEqual(source.style);
    expect(cloned.style).not.toBe(source.style);
    expect(cloned.markers?.[0]).not.toBe(source.markers?.[0]);
  });
});

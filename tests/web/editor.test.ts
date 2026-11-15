import { describe, expect, it } from "vitest";
import {
  createTopic,
  type Doc,
  type Sheet,
  type Topic,
} from "@shared/doc";
import { findTopic, walk } from "@shared/tree";
import {
  addBoundary,
  addChild,
  addRelationship,
  addSheet,
  addSibling,
  addSummary,
  copySelection,
  deleteSelection,
  dropTopic,
  indent,
  moveTopicTo,
  navigate,
  outdent,
  pasteClipboard,
  removeBoundary,
  removeRelationship,
  removeSummary,
  selectAllSiblings,
  setAllCollapsed,
  setDocTheme,
  setSheetLayout,
  setTopicLink,
  setTopicNote,
  setTopicSticker,
  setTopicText,
  toggleCollapsed,
  toggleMarker,
  updateBoundaryLabel,
  updateRelationshipLabel,
  updateSummaryText,
  updateTopicStyle,
} from "@/features/editor/actions";
import { createEditorStore } from "@/features/editor/store";

function node(id: string, children: Topic[] = []): Topic {
  return createTopic(id, { id }, children);
}

function docWith(root: Topic): Doc {
  const sheet: Sheet = {
    id: "sheet",
    title: "Test",
    layout: "unbalanced",
    root,
    relationships: [],
    summaries: [],
    boundaries: [],
  };
  return {
    schemaVersion: 1,
    id: "doc",
    title: "Test",
    themeId: "violet",
    sheets: [sheet],
  };
}

function rootOf(store: ReturnType<typeof createEditorStore>): Topic {
  return store.getState().doc.sheets[0]!.root;
}

function ids(topic: Topic): string[] {
  const result: string[] = [];
  walk(topic, (item) => result.push(item.id));
  return result;
}

describe("editor store", () => {
  it("adds children, selects them, and records history", () => {
    const store = createEditorStore(docWith(node("root")));
    const id = addChild(store, "root");

    expect(id).toBeDefined();
    expect(store.getState().selectedIds).toEqual([id]);
    expect(findTopic(rootOf(store), id!)?.text).toBe("");
    expect(store.getState().past).toHaveLength(1);
  });

  it("adds siblings after the target and refuses on the root", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a"), node("b")])),
    );

    const id = addSibling(store, "a");
    expect(id).toBeDefined();
    expect(rootOf(store).children.map((child) => child.id)).toEqual([
      "a",
      id,
      "b",
    ]);

    expect(addSibling(store, "root")).toBeUndefined();
  });

  it("undoes and redoes document changes", () => {
    const store = createEditorStore(docWith(node("root")));
    const id = addChild(store, "root")!;

    store.getState().undo();
    expect(findTopic(rootOf(store), id)).toBeUndefined();
    expect(store.getState().future).toHaveLength(1);

    store.getState().redo();
    expect(findTopic(rootOf(store), id)).toBeDefined();
    expect(store.getState().future).toHaveLength(0);
  });

  it("coalesces consecutive text edits into one history entry", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a")])),
    );

    setTopicText(store, "a", "H");
    setTopicText(store, "a", "Hello");

    expect(findTopic(rootOf(store), "a")?.text).toBe("Hello");
    expect(store.getState().past).toHaveLength(1);

    store.getState().undo();
    expect(findTopic(rootOf(store), "a")?.text).toBe("a");
  });

  it("prunes selection when the selected topic disappears", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a"), node("b")])),
    );

    store.getState().selectOnly("a");
    deleteSelection(store);

    expect(findTopic(rootOf(store), "a")).toBeUndefined();
    expect(store.getState().selectedIds).toEqual(["root"]);
  });

  it("never deletes the root", () => {
    const store = createEditorStore(docWith(node("root")));
    store.getState().selectOnly("root");
    deleteSelection(store);

    expect(rootOf(store).id).toBe("root");
    expect(store.getState().selectedIds).toEqual([]);
  });
});

describe("topic operations", () => {
  it("moves topics and blocks cycles", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a", [node("a1")]), node("b")])),
    );

    expect(moveTopicTo(store, "b", "a")).toBe(true);
    expect(ids(rootOf(store))).toContain("b");
    expect(findTopic(rootOf(store), "a")?.children[1]?.id).toBe("b");

    expect(moveTopicTo(store, "a", "a1")).toBe(false);
    expect(dropTopic(store, "root", "a", "inside")).toBe(false);
  });

  it("reorders siblings correctly when dropping before and after", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a"), node("b"), node("c")])),
    );

    expect(dropTopic(store, "a", "b", "before")).toBe(true);
    expect(rootOf(store).children.map((child) => child.id)).toEqual([
      "a",
      "b",
      "c",
    ]);

    expect(dropTopic(store, "c", "a", "before")).toBe(true);
    expect(rootOf(store).children.map((child) => child.id)).toEqual([
      "c",
      "a",
      "b",
    ]);

    expect(dropTopic(store, "c", "b", "after")).toBe(true);
    expect(rootOf(store).children.map((child) => child.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("outdents and indents topics", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a", [node("a1")]), node("b")])),
    );
    store.getState().selectOnly("a1");

    expect(outdent(store, "a1")).toBe(true);
    expect(rootOf(store).children.map((child) => child.id)).toEqual([
      "a",
      "a1",
      "b",
    ]);

    expect(indent(store, "a1")).toBe(true);
    expect(findTopic(rootOf(store), "a")?.children.map((item) => item.id)).toEqual([
      "a1",
    ]);
  });

  it("copies and pastes subtrees with fresh ids", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a", [node("a1")]), node("b")])),
    );

    store.getState().selectOnly("a");
    copySelection(store);

    const pasted = pasteClipboard(store, "b");
    expect(pasted).toHaveLength(1);
    expect(pasted[0]).not.toBe("a");

    const b = findTopic(rootOf(store), "b")!;
    expect(b.children).toHaveLength(1);
    expect(b.children[0]?.text).toBe("a");
    expect(b.children[0]?.children[0]?.text).toBe("a1");
  });

  it("navigates between parent, children, and siblings", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a", [node("a1")]), node("b")])),
    );

    store.getState().selectOnly("a");
    navigate(store, "right");
    expect(store.getState().selectedIds).toEqual(["a1"]);

    navigate(store, "left");
    expect(store.getState().selectedIds).toEqual(["a"]);

    navigate(store, "down");
    expect(store.getState().selectedIds).toEqual(["b"]);
  });

  it("selects all siblings of the current selection", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a"), node("b")])),
    );

    store.getState().selectOnly("a");
    selectAllSiblings(store);
    expect(store.getState().selectedIds).toEqual(["a", "b"]);
  });

  it("collapses and expands topics that have children", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a", [node("a1")]), node("leaf")])),
    );

    toggleCollapsed(store, "a");
    expect(findTopic(rootOf(store), "a")?.collapsed).toBe(true);

    toggleCollapsed(store, "a");
    expect(findTopic(rootOf(store), "a")?.collapsed).toBe(false);

    toggleCollapsed(store, "leaf");
    expect(findTopic(rootOf(store), "leaf")?.collapsed).toBeUndefined();
  });
});

describe("rich topic properties", () => {
  it("toggles markers per group and removes them on repeat", () => {
    const store = createEditorStore(docWith(node("root", [node("a")])));

    toggleMarker(store, ["a"], { group: "tag", value: "violet" });
    expect(findTopic(rootOf(store), "a")?.markers).toEqual([
      { group: "tag", value: "violet" },
    ]);

    toggleMarker(store, ["a"], { group: "tag", value: "violet" });
    expect(findTopic(rootOf(store), "a")?.markers).toBeUndefined();

    toggleMarker(store, ["a"], { group: "priority", value: "1" });
    toggleMarker(store, ["a"], { group: "priority", value: "2" });
    expect(findTopic(rootOf(store), "a")?.markers).toEqual([
      { group: "priority", value: "2" },
    ]);
  });

  it("toggles stickers", () => {
    const store = createEditorStore(docWith(node("root", [node("a")])));

    setTopicSticker(store, ["a"], "🚀");
    expect(findTopic(rootOf(store), "a")?.sticker).toBe("🚀");

    setTopicSticker(store, ["a"], "🚀");
    expect(findTopic(rootOf(store), "a")?.sticker).toBeUndefined();

    setTopicSticker(store, ["a"], "💡");
    setTopicSticker(store, ["a"], null);
    expect(findTopic(rootOf(store), "a")?.sticker).toBeUndefined();
  });

  it("merges and resets topic styles", () => {
    const store = createEditorStore(docWith(node("root", [node("a")])));

    updateTopicStyle(store, ["a"], {
      fill: "#f3efff",
      bold: true,
      fontSize: 16,
    });
    expect(findTopic(rootOf(store), "a")?.style).toMatchObject({
      fill: "#f3efff",
      bold: true,
      fontSize: 16,
    });

    updateTopicStyle(store, ["a"], { fill: undefined });
    expect(findTopic(rootOf(store), "a")?.style?.fill).toBeUndefined();
  });

  it("stores notes and links", () => {
    const store = createEditorStore(docWith(node("root", [node("a")])));

    setTopicNote(store, "a", "Some context");
    setTopicLink(store, "a", "https://example.com");
    expect(findTopic(rootOf(store), "a")?.note).toBe("Some context");
    expect(findTopic(rootOf(store), "a")?.link).toBe(
      "https://example.com",
    );

    setTopicNote(store, "a", "");
    setTopicLink(store, "a", "");
    expect(findTopic(rootOf(store), "a")?.note).toBeUndefined();
    expect(findTopic(rootOf(store), "a")?.link).toBeUndefined();
  });

  it("adds sheets and switches to them", () => {
    const store = createEditorStore(docWith(node("root")));

    const sheetId = addSheet(store);
    expect(store.getState().doc.sheets).toHaveLength(2);
    expect(store.getState().activeSheetId).toBe(sheetId);
    expect(
      store.getState().doc.sheets.find((sheet) => sheet.id === sheetId)?.title,
    ).toBe("Sheet 2");
  });

  it("updates theme and layout", () => {
    const store = createEditorStore(docWith(node("root")));

    setDocTheme(store, "azure");
    setSheetLayout(store, "org");
    expect(store.getState().doc.themeId).toBe("azure");
    expect(store.getState().doc.sheets[0]?.layout).toBe("org");
  });

  it("collapses or expands every branch", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a", [node("a1")]), node("b")])),
    );

    setAllCollapsed(store, true);
    expect(findTopic(rootOf(store), "root")?.collapsed).toBe(true);
    expect(findTopic(rootOf(store), "a")?.collapsed).toBe(true);
    expect(findTopic(rootOf(store), "a1")?.collapsed).toBeUndefined();

    setAllCollapsed(store, false);
    expect(findTopic(rootOf(store), "root")?.collapsed).toBeUndefined();
  });
});

describe("annotations", () => {
  it("adds, labels, and removes relationships", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a"), node("b")])),
    );

    const id = addRelationship(store, "a", "b");
    expect(id).toBeDefined();
    expect(store.getState().doc.sheets[0]?.relationships).toHaveLength(1);

    expect(addRelationship(store, "a", "b")).toBe(id);
    expect(addRelationship(store, "a", "a")).toBeUndefined();

    updateRelationshipLabel(store, id!, "Blocks");
    expect(
      store.getState().doc.sheets[0]?.relationships[0]?.label,
    ).toBe("Blocks");

    removeRelationship(store, id!);
    expect(store.getState().doc.sheets[0]?.relationships).toHaveLength(0);
  });

  it("adds summaries only for children of the parent", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a", [node("a1"), node("a2")]), node("b")])),
    );

    const id = addSummary(store, "a", ["a1", "a2", "b"], "Key points");
    expect(id).toBeDefined();
    const summary = store.getState().doc.sheets[0]?.summaries[0];
    expect(summary?.childIds).toEqual(["a1", "a2"]);
    expect(summary?.text).toBe("Key points");

    expect(addSummary(store, "a", ["b"])).toBeUndefined();

    updateSummaryText(store, id!, "Takeaways");
    expect(
      store.getState().doc.sheets[0]?.summaries[0]?.text,
    ).toBe("Takeaways");

    removeSummary(store, id!);
    expect(store.getState().doc.sheets[0]?.summaries).toHaveLength(0);
  });

  it("adds and labels one boundary per topic", () => {
    const store = createEditorStore(
      docWith(node("root", [node("a", [node("a1")])])),
    );

    const id = addBoundary(store, "a");
    expect(id).toBeDefined();
    expect(store.getState().doc.sheets[0]?.boundaries).toHaveLength(1);
    expect(addBoundary(store, "a")).toBe(id);

    updateBoundaryLabel(store, id!, "Phase 1");
    expect(
      store.getState().doc.sheets[0]?.boundaries[0]?.label,
    ).toBe("Phase 1");

    removeBoundary(store, id!);
    expect(store.getState().doc.sheets[0]?.boundaries).toHaveLength(0);
  });
});

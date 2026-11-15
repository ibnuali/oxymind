import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { createTopic } from "@shared/doc";
import { validateDoc } from "@shared/validation";
import { richDoc } from "../fixtures/documents";
import { createEditorStore } from "@/features/editor/store";
import {
  cutSelection,
  deleteSelection,
  dropTopic,
  indent,
  moveTopicTo,
  outdent,
} from "@/features/editor/actions";
import { createDraftRepository } from "@/features/editor/persist/draftRepository";
import { createSaveController } from "@/features/editor/persist/saveController";
import { createRecoveryFlow } from "@/features/editor/recovery/recoveryFlow";

function annotatedDoc() {
  const doc = richDoc(),
    sheet = doc.sheets[0]!;
  sheet.root.children[0]!.children = [createTopic("Descendant", { id: "a1" })];
  sheet.relationships.push(
    { id: "descendant", fromTopicId: "a1", toTopicId: "b" },
    { id: "keep", fromTopicId: "root", toTopicId: "b" },
  );
  sheet.boundaries.push(
    { id: "descendant", topicId: "a1" },
    { id: "keep", topicId: "b" },
  );
  sheet.summaries.push(
    { id: "nested", parentTopicId: "a", childIds: ["a1"], text: "Nested" },
    {
      id: "empty-after-edit",
      parentTopicId: "root",
      childIds: ["a"],
      text: "Only A",
    },
  );
  return doc;
}

test.each([
  ["delete", deleteSelection],
  ["cut", cutSelection],
] as const)(
  "%s reconciles removed subtree annotations in one undo step",
  (_kind, remove) => {
    const before = annotatedDoc(),
      store = createEditorStore(before);
    expect(validateDoc(before).ok).toBe(true);
    store.getState().selectOnly("a");
    remove(store);
    const after = store.getState().doc,
      sheet = after.sheets[0]!;
    expect(validateDoc(after).ok).toBe(true);
    expect(sheet.relationships.map((r) => r.id)).toEqual(["keep"]);
    expect(sheet.boundaries.map((b) => b.id)).toEqual(["keep"]);
    expect(sheet.summaries).toEqual([
      { id: "s", parentTopicId: "root", childIds: ["b"], text: "Summary" },
    ]);
    expect(after.sheets[1]).toEqual(before.sheets[1]);
    expect(store.getState().past).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().doc).toEqual(before);
  },
);

test.each(["move", "drop", "indent", "outdent"])(
  "%s preserves valid annotations and removes invalid summary children atomically",
  (kind) => {
    const before = annotatedDoc();
    if (kind === "outdent") {
      before.sheets[0]!.summaries.push({
        id: "other-nested",
        parentTopicId: "a",
        childIds: ["a1"],
        text: "Other",
      });
    }
    const store = createEditorStore(before);
    if (kind === "move") moveTopicTo(store, "a", "b");
    if (kind === "drop") dropTopic(store, "a", "b", "inside");
    if (kind === "indent") indent(store, "b");
    if (kind === "outdent") outdent(store, "a1");
    const sheet = store.getState().doc.sheets[0]!;
    expect(validateDoc(store.getState().doc).ok).toBe(true);
    expect(sheet.relationships).toEqual(before.sheets[0]!.relationships);
    expect(sheet.boundaries).toEqual(before.sheets[0]!.boundaries);
    expect(sheet.summaries.map((s) => [s.id, s.childIds])).toEqual(
      kind === "outdent"
        ? [
            ["s", ["a", "b"]],
            ["empty-after-edit", ["a"]],
          ]
        : kind === "indent"
          ? [
              ["s", ["a"]],
              ["nested", ["a1"]],
              ["empty-after-edit", ["a"]],
            ]
          : [
              ["s", ["b"]],
              ["nested", ["a1"]],
            ],
    );
    expect(store.getState().past).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().doc).toEqual(before);
  },
);

test.each(["delete", "move"])(
  "%s result persists, recovers and autosaves through strict validation",
  async (kind) => {
    const before = richDoc(),
      store = createEditorStore(before);
    store.getState().selectOnly("a");
    if (kind === "delete") deleteSelection(store);
    else moveTopicTo(store, "a", "b");
    const edited = store.getState().doc;
    const repository = createDraftRepository(
      `annotation-${crypto.randomUUID()}`,
    );
    const key = { userId: "user", mapId: before.id, tabId: "new" };
    const oldDraft = {
      ...key,
      tabId: "old",
      revision: 1,
      baseVersion: 1,
      updatedAt: 1,
      doc: edited,
    };
    await repository.put(oldDraft);
    let current = before,
      saved = false;
    const controller = createSaveController({
      repository,
      key,
      initialVersion: 1,
      onState: () => {},
      save: async (doc) => {
        expect(doc).toEqual(edited);
        saved = true;
        return { version: 2 };
      },
    });
    const flow = createRecoveryFlow({
      controller,
      repository,
      key,
      server: { doc: before, version: 1 },
      replace: (doc) => {
        current = doc;
      },
      copy: async () => {},
      restore: async () => ({ doc: before, version: 1 }),
      getVersion: () => 1,
      getDoc: () => current,
    });
    try {
      const drafts = await flow.start();
      await flow.resolveRecovery("restore-local", drafts[0]!);
      expect(current).toEqual(edited);
      await controller.flush();
      expect(saved).toBe(true);
      expect(controller.isDirty()).toBe(false);
    } finally {
      await controller.dispose();
    }
  },
);

import "fake-indexeddb/auto";
import { createDraftRepository } from "../../src/features/editor/persist/draftRepository";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HistoryPreview } from "../../src/features/editor/panels/HistoryPanel";
import { createEditorStore } from "../../src/features/editor/store";
import { it, expect, vi } from "vitest";
import { createRecoveryFlow } from "../../src/features/editor/recovery/recoveryFlow";
import { createSaveController } from "../../src/features/editor/persist/saveController";
import { richDoc } from "../fixtures/documents";
import type {
  LocalDraft,
  DraftRepository,
} from "../../src/features/editor/persist/draftRepository";
function setup() {
  let current = richDoc(),
    version = 3;
  let serverVersion = 3;
  let remote = "idle";
  const draft: LocalDraft = {
    userId: "alice",
    mapId: current.id,
    tabId: "old",
    revision: 4,
    baseVersion: 1,
    doc: { ...current, title: "local" },
    updatedAt: 1,
  };
  let rows = [draft, { ...draft, tabId: "second" }];
  const repo: DraftRepository = {
    async put(d) {
      rows = rows.filter((x) => x.tabId !== d.tabId);
      rows.push(d);
    },
    async list(u) {
      return rows.filter((d) => d.userId === u);
    },
    async remove(k) {
      rows = rows.filter((d) => d.tabId !== k.tabId);
    },
    async clearUser() {
      rows = [];
    },
    async acknowledge() {},
  };
  const save = vi.fn(async (_d: any, base: number) => {
    if (base !== serverVersion) throw { status: 409, version: serverVersion };
    return { version: ++serverVersion };
  });
  const c = createSaveController({
    repository: repo,
    key: { ...draft, tabId: "new" },
    initialVersion: 3,
    save,
    onState: (s) => {
      version = s.version;
      remote = s.remote;
    },
  });
  const replace = vi.fn((doc) => {
    current = doc;
  });
  const copy = vi.fn(async () => {});
  const restore = vi.fn(async () => ({
    doc: richDoc(),
    version: ++serverVersion,
  }));
  const flow = createRecoveryFlow({
    controller: c,
    repository: repo,
    key: { ...draft, tabId: "new" },
    server: { doc: current, version: 3 },
    replace,
    copy,
    restore,
    getVersion: () => version,
    getDoc: () => current,
  });
  return {
    flow,
    c,
    draft,
    repo,
    save,
    replace,
    copy,
    restore,
    getDoc: () => current,
    getRemote: () => remote,
  };
}
it("pauses startup, restores using draft base and preserves old-base conflict", async () => {
  const s = setup();
  const drafts = await s.flow.start();
  expect(drafts).toHaveLength(2);
  expect(s.save).not.toHaveBeenCalled();
  await s.flow.resolveRecovery("restore-local", s.draft);
  await s.c.flush();
  expect(s.save.mock.calls[0]![1]).toBe(1);
  expect(s.getDoc().title).toBe("local");
  expect(s.getRemote()).toBe("conflict");
  await s.c.dispose();
});
it("discard removes only the chosen draft; account isolation", async () => {
  const s = setup();
  await s.flow.start();
  await s.flow.resolveRecovery("discard", s.draft);
  expect((await s.repo.list("alice"))[0]!.tabId).toBe("second");
  expect(await s.repo.list("bob")).toEqual([]);
  await s.c.dispose();
});
it("save copy uses import adapter and retains draft when creation fails", async () => {
  const s = setup();
  await s.flow.start();
  s.copy.mockRejectedValueOnce(new Error("offline"));
  await expect(s.flow.resolveRecovery("save-copy", s.draft)).rejects.toThrow(
    "offline",
  );
  expect(await s.repo.list("alice")).toHaveLength(2);
  await s.flow.resolveRecovery("save-copy", s.draft);
  expect(s.copy).toHaveBeenCalledWith(s.draft.doc);
  expect(await s.repo.list("alice")).toHaveLength(1);
  await s.c.dispose();
});
it("history restore asks about dirty edits; cancel does nothing and stale restore retains document", async () => {
  const s = setup();
  await s.flow.start();
  s.c.changed({ ...richDoc(), title: "dirty" });
  const before = s.getDoc();
  expect(await s.flow.restoreCheckpoint("v", async () => "cancel")).toBe(false);
  expect(s.restore).not.toHaveBeenCalled();
  s.restore.mockRejectedValueOnce({ status: 409 });
  await expect(
    s.flow.restoreCheckpoint("v", async () => "discard"),
  ).rejects.toMatchObject({ status: 409 });
  expect(s.getDoc()).toBe(before);
  expect(s.replace).not.toHaveBeenCalled();
  await s.c.dispose();
});
it("history keep-copy happens before restore and successful restore replaces through reset adapter", async () => {
  const s = setup();
  await s.flow.start();
  s.c.changed(richDoc());
  await s.flow.restoreCheckpoint("v", async () => "keep-copy");
  expect(s.copy).toHaveBeenCalled();
  expect(s.replace).toHaveBeenCalledTimes(1);
  expect(s.c.isDirty()).toBe(false);
  await s.c.dispose();
});

it("rendered history preview is read-only and shows snapshot image and content", () => {
  const doc = richDoc();
  doc.sheets[0]!.root.image = { key: "maps/m/old.png", width: 1, height: 1 };
  const store = createEditorStore(richDoc());
  const before = store.getState();
  const snapshot = JSON.stringify(doc);
  const html = renderToStaticMarkup(createElement(HistoryPreview, { doc }));
  expect(html).toContain("maps/m/old.png");
  expect(html).toContain(doc.sheets[0]!.title);
  expect(store.getState()).toBe(before);
  expect(JSON.stringify(doc)).toBe(snapshot);
});
it("keeps an invalid draft downloadable without replacing the live editor", async () => {
  const s = setup();
  await s.flow.start();
  const invalid = structuredClone(s.draft);
  invalid.doc.sheets[0]!.root.children.push({ ...invalid.doc.sheets[0]!.root });
  await expect(
    s.flow.resolveRecovery("restore-local", invalid),
  ).rejects.toThrow("Download JSON");
  expect(s.replace).not.toHaveBeenCalled();
  await s.c.dispose();
});

it.each([false, true])("history keep-copy preserves latest memory after quota failure (copy fails: %s)", async (copyFails) => {
  const repo = createDraftRepository(crypto.randomUUID());
  const store = createEditorStore(richDoc());
  const key = { userId: "alice", mapId: store.getState().doc.id, tabId: "current" };
  let version = 3;
  const c = createSaveController({
    repository: repo, key, initialVersion: version,
    save: async () => { throw new TypeError("offline"); },
    onState: (s) => { version = s.version; },
  });
  c.pause();
  const unsubscribe = store.subscribe((s, p) => { if (s.doc !== p.doc) c.changed(s.doc); });
  const copied: unknown[] = [];
  const restore = vi.fn(async () => ({ doc: richDoc(), version: 4 }));
  const flow = createRecoveryFlow({
    controller: c, repository: repo, key,
    server: { doc: store.getState().doc, version },
    getDoc: () => store.getState().doc,
    getVersion: () => version,
    replace: (doc) => store.getState().replaceDoc(doc),
    copy: async (doc) => {
      copied.push(structuredClone(doc));
      if (copyFails) throw new Error("copy unavailable");
    }, restore,
  });
  try {
    store.getState().apply((d) => { d.title = "older persisted"; });
    await c.settle();
    vi.spyOn(repo, "put").mockRejectedValue(new DOMException("quota", "QuotaExceededError"));
    store.getState().apply((d) => {
      d.title = "LATEST UNSAVED";
      d.sheets[0]!.root.text = "Latest exact content — 日本語";
    });
    const latest = structuredClone(store.getState().doc);
    const past = store.getState().past;
    expect((await repo.list("alice"))[0]!.doc.title).toBe("older persisted");
    if (copyFails) {
      await expect(flow.restoreCheckpoint("v", async () => "keep-copy")).rejects.toThrow("copy unavailable");
      expect(restore).not.toHaveBeenCalled();
      expect(store.getState().doc).toEqual(latest);
      expect(store.getState().past).toBe(past);
      expect(c.isDirty()).toBe(true);
      expect((await repo.list("alice"))[0]!.doc.title).toBe("older persisted");
    } else {
      expect(await flow.restoreCheckpoint("v", async () => "keep-copy")).toBe(true);
      expect(restore).toHaveBeenCalledTimes(1);
      expect(store.getState().past).toHaveLength(0);
      expect(c.isDirty()).toBe(false);
    }
    expect(copied).toEqual([latest]);
  } finally {
    unsubscribe();
    await c.dispose();
  }
});

import "fake-indexeddb/auto";
import { it, expect, vi } from "vitest";
import {
  logoutDrafts,
  registerWriter,
} from "../../src/features/editor/persist/accountWriters";
import { draftRepository } from "../../src/features/editor/persist/draftRepository";
import { createSaveController } from "../../src/features/editor/persist/saveController";
import { richDoc } from "../fixtures/documents";
it("allows cancelling logout even when another tab may have an uncommitted draft", async () => {
  const userId = crypto.randomUUID();
  const confirm = vi.fn(() => false);
  expect(await logoutDrafts(userId, confirm)).toBe(false);
  expect(confirm).toHaveBeenCalledTimes(1);
});
it("confirmed logout stops pending writers, clears account drafts and fences late writes", async () => {
  const key = { userId: crypto.randomUUID(), mapId: "map", tabId: "tab" };
  const save = vi.fn(async () => ({ version: 2 }));
  const c = createSaveController({
    repository: draftRepository,
    key,
    initialVersion: 1,
    save,
    onState: () => {},
  });
  const unregister = registerWriter(key.userId, c);
  try {
    c.changed(richDoc());
    expect(await logoutDrafts(key.userId, () => true)).toBe(true);
    expect(await draftRepository.list(key.userId)).toEqual([]);
    await c.flush();
    expect(save).not.toHaveBeenCalled();
    await expect(
      draftRepository.put({
        ...key,
        revision: 4,
        baseVersion: 1,
        doc: richDoc(),
        updatedAt: 1,
      }),
    ).rejects.toThrow();
  } finally {
    unregister();
    await c.dispose();
  }
});

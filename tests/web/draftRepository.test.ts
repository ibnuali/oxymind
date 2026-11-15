import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import { createDraftRepository } from "../../src/features/editor/persist/draftRepository";
import { richDoc } from "../fixtures/documents";
it("orders writes, isolates tabs/accounts and acknowledges only the sent revision", async () => {
  const r = createDraftRepository(`test-${crypto.randomUUID()}`);
  const d = {
    userId: "a",
    mapId: "m",
    tabId: "t",
    revision: 1,
    baseVersion: 1,
    doc: richDoc(),
    updatedAt: 1,
  };
  await Promise.all([
    r.put(d),
    r.put({ ...d, revision: 2 }),
    r.put({ ...d, tabId: "other" }),
    r.put({ ...d, userId: "b" }),
  ]);
  await r.acknowledge(d, 1, 2);
  expect((await r.list("a", "m")).find((x) => x.tabId === "t")).toMatchObject({
    revision: 2,
    baseVersion: 2,
  });
  await r.acknowledge(d, 2, 3);
  expect((await r.list("a", "m")).length).toBe(1);
  await r.clearUser("a");
  expect(await r.list("a", "m")).toEqual([]);
  expect((await r.list("b", "m")).length).toBe(1);
});
it("logout cleanup fences late tab writes until explicit same-account login", async () => {
  const r = createDraftRepository(crypto.randomUUID());
  const d = {
    userId: "a",
    mapId: "m",
    tabId: "t",
    revision: 1,
    baseVersion: 1,
    doc: richDoc(),
    updatedAt: 1,
  };
  await r.put(d);
  await r.clearUser("a");
  await expect(r.put({ ...d, revision: 2 })).rejects.toThrow();
  expect(await r.list("a")).toEqual([]);
  await r.activateUser("a");
  await r.put({ ...d, revision: 3 });
  expect(await r.list("a")).toHaveLength(1);
});
it("discarding a listed draft cannot delete a newer edit from that tab", async () => {
  const r = createDraftRepository(crypto.randomUUID());
  const d = {
    userId: "a",
    mapId: "m",
    tabId: "active",
    revision: 1,
    baseVersion: 1,
    doc: richDoc(),
    updatedAt: 1,
  };
  await r.put(d);
  const listed = (await r.list("a", "m"))[0]!;
  await r.put({ ...d, revision: 2 });
  await r.remove(listed);
  expect((await r.list("a", "m"))[0]!.revision).toBe(2);
});
it("rejects an aborted IndexedDB quota transaction without committing a draft", async () => {
  const { vi } = await import("vitest");
  const r = createDraftRepository(crypto.randomUUID());
  await r.list("a");
  const put = vi
    .spyOn(IDBObjectStore.prototype, "put")
    .mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
  try {
    await expect(
      r.put({
        userId: "a",
        mapId: "m",
        tabId: "t",
        revision: 1,
        baseVersion: 1,
        doc: richDoc(),
        updatedAt: 1,
      }),
    ).rejects.toThrow();
  } finally {
    put.mockRestore();
  }
  expect(await r.list("a")).toEqual([]);
});

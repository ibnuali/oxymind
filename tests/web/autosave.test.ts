import "fake-indexeddb/auto";
import { afterEach, it, expect, vi } from "vitest";
import { createDraftRepository } from "../../src/features/editor/persist/draftRepository";
import { createSaveController } from "../../src/features/editor/persist/saveController";
import { richDoc } from "../fixtures/documents";
function memoryRepository() {
  const rows = new Map<string, any>();
  return {
    async put(d: any) {
      rows.set(d.tabId, d);
    },
    async list(u: string, m?: string) {
      return [...rows.values()].filter(
        (d) => d.userId === u && (!m || d.mapId === m),
      );
    },
    async acknowledge(k: any, r: number, v: number) {
      const d = rows.get(k.tabId);
      if (d?.revision === r) rows.delete(k.tabId);
      else if (d) rows.set(k.tabId, { ...d, baseVersion: v });
    },
    async remove(k: any) {
      rows.delete(k.tabId);
    },
    async clearUser() {
      rows.clear();
    },
  };
}
const key = { userId: "a", mapId: "m", tabId: "t" };
afterEach(() => vi.useRealTimers());
function setup(
  save = vi.fn(async () => ({ version: 2 })),
  repository: import("../../src/features/editor/persist/draftRepository").DraftRepository = memoryRepository(),
) {
  const states: any[] = [];
  const c = createSaveController({
    repository,
    key,
    initialVersion: 1,
    save,
    onState: (s) => states.push(s),
  });
  return { c, save, repository, states };
}
it("retains revision 2 when revision 1 acknowledges late, single flight", async () => {
  const { c, repository, save } = setup(
    vi.fn(
      () =>
        new Promise<{ version: number }>((resolve) => {
          finish = resolve;
        }),
    ),
  );
  let finish!: (v: { version: number }) => void;
  c.changed(richDoc());
  const flight = c.flush();
  await new Promise((r) => setTimeout(r, 20));
  c.changed({ ...richDoc(), title: "new" });
  await new Promise((r) => setTimeout(r, 300));
  finish({ version: 2 });
  await flight;
  expect((await repository.list("a", "m"))[0]).toMatchObject({
    revision: 2,
    baseVersion: 2,
    doc: { title: "new" },
  });
  expect(save).toHaveBeenCalledTimes(1);
  await c.dispose();
});
it("debounces local at 250ms and remote at 800ms and caps max wait", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const { c, save } = setup();
  c.changed(richDoc());
  await vi.advanceTimersByTimeAsync(799);
  expect(save).toHaveBeenCalledTimes(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(save).toHaveBeenCalledTimes(1);
  await c.dispose();
  const b = setup();
  for (let i = 0; i < 10; i++) {
    b.c.changed(richDoc());
    await vi.advanceTimersByTimeAsync(500);
  }
  expect(b.save).toHaveBeenCalledTimes(1);
  await b.c.dispose();
});
it.each([400, 401, 403, 404, 409, 413])(
  "blocks permanent %s even after edits/reconnect",
  async (status) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const { c, save, states } = setup(
      vi.fn(async () => {
        throw { status, version: 7 };
      }),
    );
    c.changed(richDoc());
    await c.flush();
    c.changed(richDoc());
    c.retry();
    await vi.advanceTimersByTimeAsync(60000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(states.at(-1).remote).toBe(status === 409 ? "conflict" : "error");
    await c.dispose();
  },
);
it("backs off transient failures, online accelerates, pause/settle and dispose suppress callbacks", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const { c, save, states } = setup(
    vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValue({ version: 2 }),
  );
  c.changed(richDoc());
  await c.flush();
  expect(states.at(-1).remote).toBe("retrying");
  await vi.advanceTimersByTimeAsync(999);
  expect(save).toHaveBeenCalledTimes(1);
  c.retry();
  await vi.advanceTimersByTimeAsync(0);
  expect(save).toHaveBeenCalledTimes(2);
  c.pause();
  await c.settle();
  c.resetBase(richDoc(), 3);
  c.resume();
  await c.dispose();
  const n = states.length;
  c.changed(richDoc());
  await vi.advanceTimersByTimeAsync(30000);
  expect(states.length).toBe(n);
});
it("reports quota failure honestly while allowing remote save", async () => {
  const r = createDraftRepository(crypto.randomUUID());
  r.put = async () => {
    throw new Error("quota");
  };
  const { c, states, save } = setup(undefined, r);
  c.changed(richDoc());
  await c.flush();
  expect(save).toHaveBeenCalledTimes(1);
  expect(states.some((s) => s.local === "error")).toBe(true);
  await c.dispose();
});
it("dispose during a request keeps subsequent edits and suppresses late state callbacks", async () => {
  let finish!: (v: { version: number }) => void;
  const s = setup(
    vi.fn(
      () =>
        new Promise<{ version: number }>((r) => {
          finish = r;
        }),
    ),
  );
  s.c.changed(richDoc());
  const saving = s.c.flush();
  await new Promise((r) => setTimeout(r, 5));
  s.c.changed({ ...richDoc(), title: "after" });
  const done = s.c.dispose();
  const n = s.states.length;
  finish({ version: 2 });
  await saving;
  await done;
  expect(s.states).toHaveLength(n);
  expect((await s.repository.list("a", "m"))[0]).toMatchObject({
    doc: { title: "after" },
    baseVersion: 2,
  });
});
it("local status waits for the 250ms write and acknowledges storage completion", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const repo = memoryRepository();
  const put = vi.spyOn(repo, "put");
  const s = setup(undefined, repo);
  s.c.changed(richDoc());
  expect(s.states.at(-1).local).toBe("pending");
  await vi.advanceTimersByTimeAsync(249);
  expect(put).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(put).toHaveBeenCalledTimes(1);
  expect(s.states.at(-1).local).toBe("saved");
  await s.c.dispose();
});
it("new edits respect transient backoff and retry delays cap at thirty seconds", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const s = setup(
    vi.fn(async () => {
      throw new TypeError("offline");
    }),
  );
  s.c.changed(richDoc());
  await s.c.flush();
  for (const delay of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
    const before = s.save.mock.calls.length;
    s.c.changed({ ...richDoc(), title: String(before) });
    await vi.advanceTimersByTimeAsync(delay - 1);
    expect(s.save).toHaveBeenCalledTimes(before);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.save).toHaveBeenCalledTimes(before + 1);
  }
  await s.c.dispose();
});

it("explicit retry after local validation failure saves corrected doc and permits base reset", async () => {
  const s = setup();
  const invalid = richDoc();
  invalid.sheets[0]!.root.children.push(structuredClone(invalid.sheets[0]!.root));
  try {
    s.c.changed(invalid);
    await s.c.flush();
    expect(s.states.at(-1).remote).toBe("error");
    expect(s.save).not.toHaveBeenCalled();
    const corrected = richDoc();
    s.c.changed(corrected);
    // The UI's Retry save uses overwrite with the current known base.
    await s.c.overwrite(corrected, 1);
    expect(s.save).toHaveBeenCalledExactlyOnceWith(corrected, 1);
    expect(s.states.at(-1).remote).toBe("saved");
    expect(s.c.isDirty()).toBe(false);
    s.c.pause();
    await s.c.settle();
    expect(() => s.c.resetBase(corrected, 2)).not.toThrow();
  } finally {
    await s.c.dispose();
  }
});

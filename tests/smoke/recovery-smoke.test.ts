import { createThumbnailWriter } from "../../src/features/editor/persist/thumbnail";
import { saveMapRevision } from "../../server/lib/mapVersions";
// Harness smoke: production controller/recovery/repository + real local D1/R2. No browser is driven.
import "fake-indexeddb/auto";
import { it, expect, vi } from "vitest";
import { worker } from "../helpers/worker";
import { createDraftRepository } from "../../src/features/editor/persist/draftRepository";
import {
  createSaveController,
  type SaveStatus,
} from "../../src/features/editor/persist/saveController";
import { createRecoveryFlow } from "../../src/features/editor/recovery/recoveryFlow";
import { buildAutosavePayload } from "../../src/features/editor/persist/autosavePayload";
import { createEditorStore } from "../../src/features/editor/store";
it("two tabs, reload, reconnect, expired session, image checkpoint restore and account isolation", async () => {
  const w = await worker();
  const repo = createDraftRepository(crypto.randomUUID());
  const controllers: ReturnType<typeof createSaveController>[] = [];
  try {
    const { map } = (await (
      await w.request("/maps", "POST", {})
    ).json()) as any;
    const key = { userId: "alice", mapId: map.id, tabId: "tab-a" };
    let online = false,
      session = true,
      calls = 0;
    let status: SaveStatus;
    let current = map.doc;
    const create = (tabId: string, base = 1) => {
      const c = createSaveController({
        repository: repo,
        key: { ...key, tabId },
        initialVersion: base,
        onState: (s) => {
          status = s;
        },
        save: async (doc, version) => {
          calls++;
          if (!online) throw new TypeError("offline");
          const response = await w.request(
            `/maps/${map.id}`,
            "PATCH",
            buildAutosavePayload(doc, version),
            session ? "alice" : null,
          );
          const result = (await response.json()) as any;
          if (!response.ok)
            throw { status: response.status, version: result.version };
          return result;
        },
      });
      controllers.push(c);
      return c;
    };
    let a = create("tab-a");
    a.changed({ ...map.doc, title: "offline edit" });
    await new Promise((r) => setTimeout(r, 280));
    expect((await repo.list("alice", map.id))[0].doc.title).toBe(
      "offline edit",
    );
    await a.dispose();
    // Online reload offers the committed draft, and does not write until recovery is chosen.
    a = create("reload");
    const flow = createRecoveryFlow({
      controller: a,
      repository: repo,
      key: { ...key, tabId: "reload" },
      server: map,
      replace: (d) => {
        current = d;
      },
      copy: (d) => w.request("/maps/import", "POST", { doc: d }),
      getVersion: () => status.version,
      getDoc: () => current,
      restore: async (id, baseVersion) => {
        const r = await w.request(
          `/maps/${map.id}/versions/${id}/restore`,
          "POST",
          { baseVersion },
        );
        const result = (await r.json()) as any;
        if (!r.ok) throw { status: r.status };
        return result.map;
      },
    });
    const drafts = await flow.start();
    expect(calls).toBe(0);
    await flow.resolveRecovery("restore-local", drafts[0]);
    await a.flush();
    expect(status!.remote).toBe("retrying");
    online = true;
    a.retry();
    await new Promise((r) => setTimeout(r, 100));
    await a.settle();
    expect(status!.remote).toBe("saved");
    const b = create("tab-b");
    b.changed({ ...map.doc, title: "other tab" });
    await b.flush();
    expect(status!.remote).toBe("conflict");
    expect(
      (await repo.list("alice", map.id)).some((d) => d.tabId === "tab-b"),
    ).toBe(true);
    await b.dispose();
    // A new session saves an attachment, then removes it. The forced checkpoint still restores its R2 binary.
    const latest = ((await (await w.request(`/maps/${map.id}`)).json()) as any)
      .map;
    const imageKey = `maps/${map.id}/snapshot.png`;
    await w.env.BUCKET.put(imageKey, new Uint8Array([1, 2, 3]));
    await w.env.DB.prepare("INSERT INTO attachments VALUES(?,?,?,?,?,?)")
      .bind("smoke-image", map.id, imageKey, "image/png", 3, Date.now())
      .run();
    const withImage = structuredClone(latest.doc);
    withImage.sheets[0].root.image = { key: imageKey, width: 1, height: 1 };
    await w.request(`/maps/${map.id}`, "PATCH", {
      doc: withImage,
      baseVersion: latest.version,
    });
    const v = (
      (await (await w.request(`/maps/${map.id}/versions`)).json()) as any
    ).versions[0];
    // Restoring the first checkpoint takes a new checkpoint of the image-bearing current revision.
    const firstRestore = await w.request(
      `/maps/${map.id}/versions/${v.id}/restore`,
      "POST",
      { baseVersion: latest.version + 1 },
    );
    expect(firstRestore.status).toBe(200);
    const imageCheckpoint = (
      (await (await w.request(`/maps/${map.id}/versions`)).json()) as any
    ).versions.find((x: any) => x.sourceVersion === latest.version + 1);
    const imageRestore = await w.request(
      `/maps/${map.id}/versions/${imageCheckpoint.id}/restore`,
      "POST",
      { baseVersion: latest.version + 2 },
    );
    expect(imageRestore.status).toBe(200);
    const restored = ((await imageRestore.json()) as any).map;
    expect(restored.doc.sheets[0].root.image.key).toBe(imageKey);
    expect(await w.env.BUCKET.get(imageKey)).toBeTruthy();
    const store = createEditorStore(current);
    store.getState().apply((d) => {
      d.title = "before restore";
    });
    expect(store.getState().past.length).toBeGreaterThan(0);
    store.getState().replaceDoc(restored.doc);
    expect(store.getState().past).toHaveLength(0);
    const expired = create("expired", restored.version);
    session = false;
    expired.changed({ ...restored.doc, title: "expired edit" });
    await expired.flush();
    const before = calls;
    expired.retry();
    await new Promise((r) => setTimeout(r, 1100));
    expect(calls).toBe(before);
    expect(status!.remote).toBe("error");
    await expired.dispose();
    for (const c of controllers) await c.dispose();
    await repo.clearUser("alice");
    expect(await repo.list("alice")).toEqual([]);
    expect(await repo.list("bob")).toEqual([]);
    await expect(
      repo.put({
        ...key,
        revision: 99,
        baseVersion: 1,
        doc: map.doc,
        updatedAt: 1,
      }),
    ).rejects.toThrow();
    await repo.activateUser("alice");
    expect(await repo.list("alice")).toEqual([]);
  } finally {
    for (const c of controllers) await c.dispose();
    await w.close();
  }
}, 30000);

it("two saves within thumbnail throttle retain a readable thumbnail after inactivity; restore forces freshness", async () => {
  const w = await worker();
  const m = ((await (await w.request("/maps", "POST", {})).json()) as any).map;
  const save = (baseVersion: number, now: number) => saveMapRevision(w.env, {
    ownerId: "alice", mapId: m.id, baseVersion, now, doc: m.doc, reason: "autosave",
  });
  const key = `thumbs/${m.id}.png`;
  let uploads = 0;
  const writer = createThumbnailWriter(async (doc) => {
    uploads++;
    await w.env.BUCKET.put(key, new TextEncoder().encode(doc.title));
    await w.env.DB.prepare("UPDATE maps SET thumbnail_key=? WHERE id=?").bind(key, m.id).run();
  });
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    m.doc.title = "first thumbnail";
    await save(1, now);
    writer.request(m.doc);
    await writer.settle();
    m.doc = { ...m.doc, title: "second save" };
    await save(2, now + 1000);
    writer.request(m.doc);
    await writer.settle();
    clock.mockReturnValue(now + 60000);
    await writer.settle();
    expect(uploads).toBe(1);
    const thumbnail = await w.request(`/maps/${m.id}/thumbnail`);
    expect(thumbnail.status).toBe(200);
    expect(await thumbnail.text()).toBe("first thumbnail");
    const checkpoint = ((await (await w.request(`/maps/${m.id}/versions`)).json()) as any).versions[0];
    const response = await w.request(`/maps/${m.id}/versions/${checkpoint.id}/restore`, "POST", { baseVersion: 3 });
    expect(response.status).toBe(200);
    const restored = ((await response.json()) as any).map;
    expect((await w.request(`/maps/${m.id}/thumbnail`)).status).toBe(404);
    writer.request(restored.doc, true);
    await writer.settle();
    expect(uploads).toBe(2);
    expect(await (await w.request(`/maps/${m.id}/thumbnail`)).text()).toBe(restored.doc.title);
  } finally {
    clock.mockRestore();
    writer.dispose();
    await w.close();
  }
}, 30000);

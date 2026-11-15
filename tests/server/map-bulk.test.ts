import { beforeAll, afterAll, it, expect } from "vitest";
import { worker } from "../helpers/worker";
import { saveMapRevision } from "../../server/lib/mapVersions";
let w: Awaited<ReturnType<typeof worker>>;
beforeAll(async () => {
  w = await worker();
}, 30000);
afterAll(() => w?.close());
async function create(owner = "alice") {
  return ((await (await w.request("/maps", "POST", {}, owner)).json()) as any)
    .map;
}
async function tag(name: string, owner = "alice") {
  return (
    (await (await w.request("/tags", "POST", { name }, owner)).json()) as any
  ).tag;
}
async function bulk(ids: string[], action: any) {
  return w.request("/maps/bulk", "POST", { ids, action });
}
it("rejects malformed, duplicate, foreign targets/references without partial updates", async () => {
  const a = await create(),
    b = await create("bob");
  const foreign = await tag("foreign", "bob");
  for (const ids of [
    [],
    [a.id, a.id],
    Array.from({ length: 51 }, (_, i) => String(i)),
  ])
    expect((await bulk(ids, { type: "star", starred: true })).status).toBe(400);
  for (const action of [
    { type: "purge" },
    { type: "move" },
    { type: "star", starred: "yes" },
    { type: "add-tags", tagIds: [] },
  ])
    expect((await bulk([a.id], action)).status).toBe(400);
  expect(
    (await bulk([a.id, b.id], { type: "star", starred: true })).status,
  ).toBe(404);
  expect(
    (await bulk([a.id], { type: "add-tags", tagIds: [foreign.id] })).status,
  ).toBe(404);
  const folder = (
    (await (
      await w.request("/folders", "POST", { name: "Foreign" }, "bob")
    ).json()) as any
  ).folder;
  expect(
    (await bulk([a.id], { type: "move", folderId: folder.id })).status,
  ).toBe(404);
  const after = ((await (await w.request(`/maps/${a.id}`)).json()) as any).map;
  expect(after.starred).toBe(false);
  expect(after.tags).toEqual([]);
  expect(after.folderId).toBe(null);
  expect(after.version).toBe(1);
});
it("checks union tag cap across entire batch and lifecycle all-or-nothing", async () => {
  const a = await create(),
    b = await create();
  const tags = [];
  for (let i = 0; i < 11; i++) tags.push(await tag("T" + i));
  expect(
    (
      await bulk([a.id], {
        type: "add-tags",
        tagIds: tags.slice(0, 10).map((t) => t.id),
      })
    ).status,
  ).toBe(200);
  expect(
    (await bulk([a.id, b.id], { type: "add-tags", tagIds: [tags[10].id] }))
      .status,
  ).toBe(409);
  expect(
    ((await (await w.request(`/maps/${b.id}`)).json()) as any).map.tags,
  ).toEqual([]);
  expect((await bulk([a.id, b.id], { type: "restore" })).status).toBe(409);
  await bulk([a.id], { type: "trash" });
  expect(
    (await bulk([a.id, b.id], { type: "star", starred: true })).status,
  ).toBe(409);
  expect((await bulk([a.id, b.id], { type: "restore" })).status).toBe(409);
  expect((await bulk([a.id], { type: "restore" })).status).toBe(200);
  expect(
    (await bulk([a.id, b.id], { type: "remove-tags", tagIds: [tags[0].id] }))
      .status,
  ).toBe(200);
  expect(
    ((await (await w.request(`/maps/${a.id}`)).json()) as any).map.tags,
  ).toHaveLength(9);
});
it("two real concurrent tag requests cannot exceed ten tags; trash fences autosave", async () => {
  const a = await create();
  const tags = [];
  for (let i = 0; i < 11; i++) tags.push(await tag("Race" + i));
  await bulk([a.id], {
    type: "add-tags",
    tagIds: tags.slice(0, 9).map((t) => t.id),
  });
  const responses = await Promise.all(
    tags
      .slice(9)
      .map((t) => bulk([a.id], { type: "add-tags", tagIds: [t.id] })),
  );
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(
    ((await (await w.request(`/maps/${a.id}`)).json()) as any).map.tags,
  ).toHaveLength(10);
  await bulk([a.id], { type: "trash" });
  await expect(
    saveMapRevision(w.env, {
      ownerId: "alice",
      mapId: a.id,
      baseVersion: 1,
      doc: a.doc,
      now: Date.now(),
      reason: "autosave",
    }),
  ).rejects.toMatchObject({ status: 404 });
  expect(
    (
      await w.env.DB.prepare("SELECT version FROM maps WHERE id=?")
        .bind(a.id)
        .first<any>()
    ).version,
  ).toBe(1);
  expect(
    (
      await w.env.DB.prepare("SELECT * FROM map_versions WHERE map_id=?")
        .bind(a.id)
        .all()
    ).results,
  ).toEqual([]);
});
it("bulk50 succeeds and a real constraint failure rolls the entire batch back", async () => {
  const { bulkMaps } = await import("../../server/lib/workspace");
  const { insertMapStatement } = await import("../../server/lib/maps");
  const { createDocFromTemplate } = await import("../../shared/templates");
  const ids = Array.from({ length: 50 }, (_, i) => `bulk50-${i}`);
  await w.env.DB.batch(
    ids.map((id) =>
      insertMapStatement(w.env.DB, {
        id,
        ownerId: "alice",
        doc: createDocFromTemplate("blank", id),
        now: 1,
      }),
    ),
  );
  const db = w.env.DB;
  const failing = {
    prepare: db.prepare.bind(db),
    batch: (statements: D1PreparedStatement[]) =>
      db.batch([
        ...statements,
        db.prepare("INSERT INTO users SELECT * FROM users WHERE id='alice'"),
      ]),
  } as D1Database;
  await expect(
    bulkMaps(failing, "alice", {
      ids,
      action: { type: "star", starred: true },
    }),
  ).rejects.toThrow();
  expect(
    (
      await db
        .prepare(
          "SELECT count(*) n FROM maps WHERE id LIKE 'bulk50-%' AND starred=1",
        )
        .first<any>()
    ).n,
  ).toBe(0);
  const response = await bulk(ids, { type: "star", starred: true });
  expect(response.status).toBe(200);
  expect(((await response.json()) as any).updatedIds).toHaveLength(50);
  const t = await tag("bulk50 tag");
  expect((await bulk(ids, { type: "add-tags", tagIds: [t.id] })).status).toBe(
    200,
  );
  expect(
    (
      await db
        .prepare("SELECT count(*) n FROM map_tags WHERE tag_id=?")
        .bind(t.id)
        .first<any>()
    ).n,
  ).toBe(50);
  expect((await bulk(ids, { type: "trash" })).status).toBe(200);
  expect(
    (
      await db
        .prepare(
          "SELECT count(*) n FROM maps WHERE id LIKE 'bulk50-%' AND trashed_at IS NOT NULL",
        )
        .first<any>()
    ).n,
  ).toBe(50);
  expect((await bulk(ids, { type: "restore" })).status).toBe(200);
});
it("bulk trash arriving inside an autosave validation/write gap rejects final CAS and checkpoint", async () => {
  const m = await create(),
    db = w.env.DB;
  const env = {
    ...w.env,
    DB: {
      prepare: db.prepare.bind(db),
      batch: async (statements: D1PreparedStatement[]) => {
        expect((await bulk([m.id], { type: "trash" })).status).toBe(200);
        return db.batch(statements);
      },
    } as D1Database,
  };
  await expect(
    saveMapRevision(env, {
      ownerId: "alice",
      mapId: m.id,
      baseVersion: 1,
      doc: { ...m.doc, title: "late" },
      now: Date.now(),
      reason: "autosave",
    }),
  ).rejects.toMatchObject({ status: 404 });
  const row = await db
    .prepare("SELECT * FROM maps WHERE id=?")
    .bind(m.id)
    .first<any>();
  expect(row.version).toBe(1);
  expect(JSON.parse(row.doc)).toEqual(m.doc);
  expect(
    (
      await db
        .prepare("SELECT * FROM map_versions WHERE map_id=?")
        .bind(m.id)
        .all()
    ).results,
  ).toEqual([]);
});
it("competing bulk trash and tag requests never partially write a batch", async () => {
  const a = await create(),
    b = await create(),
    t = await tag("lifecycle race");
  const [trash, add] = await Promise.all([
    bulk([a.id], { type: "trash" }),
    bulk([a.id, b.id], { type: "add-tags", tagIds: [t.id] }),
  ]);
  expect(trash.status).toBe(200);
  expect([200, 409]).toContain(add.status);
  const count = (
    await w.env.DB.prepare("SELECT count(*) n FROM map_tags WHERE tag_id=?")
      .bind(t.id)
      .first<any>()
  ).n;
  expect(count).toBe(add.status === 200 ? 2 : 0);
});

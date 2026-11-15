import { URL } from "node:url";
import { beforeAll, afterAll, it, expect } from "vitest";
import { worker } from "../helpers/worker";
import { saveMapRevision } from "../../server/lib/mapVersions";
import { runMaintenance } from "../../server/lib/maintenance";
let w: Awaited<ReturnType<typeof worker>>;
beforeAll(async () => {
  w = await worker();
}, 30000);
afterAll(async () => w?.close());
async function create() {
  return ((await (await w.request("/maps", "POST", {})).json()) as any).map;
}
async function versions(id: string) {
  return ((await (await w.request(`/maps/${id}/versions`)).json()) as any)
    .versions;
}
async function save(
  m: any,
  base: number,
  now: number,
  reason: "autosave" | "rename" | "restore" = "autosave",
) {
  return saveMapRevision(w.env, {
    ownerId: "alice",
    mapId: m.id,
    baseVersion: base,
    doc: m.doc,
    reason,
    now,
  });
}
it("checkpoints first write and exact five minute boundary; restore is monotonic and preserves metadata", async () => {
  const m = await create();
  const original = structuredClone(m.doc);
  let now = Date.now();
  m.doc.title = "second";
  await save(m, 1, now);
  expect((await versions(m.id))[0].sourceVersion).toBe(1);
  await save(m, 2, now + 299999);
  expect((await versions(m.id)).length).toBe(1);
  await save(m, 3, now + 300000, "rename");
  expect((await versions(m.id)).length).toBe(2);
  await w.request(`/maps/${m.id}`, "PATCH", { starred: true });
  await w.request(`/maps/${m.id}/share`, "POST");
  const checkpoints = await versions(m.id);
  const old = checkpoints.find((v: any) => v.sourceVersion === 1);
  const detail = (await (
    await w.request(`/maps/${m.id}/versions/${old.id}`)
  ).json()) as any;
  expect(detail.version.doc).toEqual(original);
  const r = await w.request(
    `/maps/${m.id}/versions/${old.id}/restore`,
    "POST",
    { baseVersion: 4 },
  );
  expect(r.status).toBe(200);
  const { map } = (await r.json()) as any;
  expect(map.version).toBe(5);
  expect(map.doc).toEqual(original);
  expect(map.title).toBe(original.title);
  expect(map.starred).toBe(true);
  expect(map.shareToken).toBeTruthy();
  const before = await versions(m.id);
  expect(before.find((v: any) => v.sourceVersion === 4).reason).toBe("restore");
  expect(
    (
      await w.request(`/maps/${m.id}/versions/${old.id}/restore`, "POST", {
        baseVersion: 4,
      })
    ).status,
  ).toBe(409);
  expect(await versions(m.id)).toEqual(before);
});
it("concurrent saves have one winner and no phantom checkpoint; rename requires CAS", async () => {
  const m = await create();
  const now = Date.now();
  const results = await Promise.allSettled([save(m, 1, now), save(m, 1, now)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(await versions(m.id)).toHaveLength(1);
  expect(
    (await w.request(`/maps/${m.id}`, "PATCH", { title: "renamed" })).status,
  ).toBe(400);
  expect(
    (
      await w.request(`/maps/${m.id}`, "PATCH", {
        title: "renamed",
        baseVersion: 1,
      })
    ).status,
  ).toBe(409);
  expect(
    (
      await w.request(`/maps/${m.id}`, "PATCH", {
        title: "renamed",
        baseVersion: 2,
      })
    ).status,
  ).toBe(200);
});
it("owner/trash guards and purge cascade", async () => {
  const m = await create();
  await save(m, 1, Date.now());
  const v = (await versions(m.id))[0];
  for (const suffix of ["/versions", `/versions/${v.id}`])
    expect(
      (await w.request(`/maps/${m.id}${suffix}`, "GET", undefined, "bob"))
        .status,
    ).toBe(404);
  await w.request(`/maps/${m.id}`, "DELETE");
  await expect(save(m, 2, Date.now())).rejects.toMatchObject({ status: 404 });
  expect(
    (
      await w.request(`/maps/${m.id}/versions/${v.id}/restore`, "POST", {
        baseVersion: 2,
      })
    ).status,
  ).toBe(404);
  await w.request(`/maps/${m.id}?purge=1`, "DELETE");
  expect(
    (
      await w.env.DB.prepare(
        "SELECT count(*) n FROM map_versions WHERE map_id=?",
      )
        .bind(m.id)
        .first<any>()
    ).n,
  ).toBe(0);
});
it("retains twenty checkpoints and prunes expired snapshots", async () => {
  const m = await create();
  const now = Date.now();
  for (let i = 1; i <= 23; i++) await save(m, i, now + i * 300000);
  expect(await versions(m.id)).toHaveLength(20);
  await w.env.DB.prepare("UPDATE map_versions SET created_at=? WHERE map_id=?")
    .bind(now - 31 * 86400000, m.id)
    .run();
  await runMaintenance(w.env);
  expect(await versions(m.id)).toHaveLength(0);
});
it("retains R2 assets referenced only by checkpoints and validates restore attachments", async () => {
  const m = await create();
  const key = `maps/${m.id}/old.png`;
  await w.env.BUCKET.put(key, new Uint8Array([1, 2, 3]));
  await w.env.DB.prepare("INSERT INTO attachments VALUES (?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), m.id, key, "image/png", 3, Date.now())
    .run();
  m.doc.sheets[0].root.image = { key, width: 1, height: 1 };
  await save(m, 1, Date.now());
  delete m.doc.sheets[0].root.image;
  await save(m, 2, Date.now(), "restore");
  await runMaintenance(w.env);
  expect(await w.env.BUCKET.get(key)).toBeTruthy();
  const old = (await versions(m.id)).find((v: any) => v.sourceVersion === 2);
  const r = await w.request(
    `/maps/${m.id}/versions/${old.id}/restore`,
    "POST",
    { baseVersion: 3 },
  );
  expect(r.status).toBe(200);
  expect(((await r.json()) as any).map.doc.sheets[0].root.image.key).toBe(key);
});
it("SQL failure rolls back checkpoint and update; trash race leaves no phantom snapshot", async () => {
  const m = await create();
  const db = w.env.DB;
  const failing = {
    ...w.env,
    DB: {
      prepare: db.prepare.bind(db),
      batch: async (statements: D1PreparedStatement[]) =>
        db.batch([
          ...statements,
          db.prepare("INSERT INTO table_that_does_not_exist VALUES (1)"),
        ]),
    } as D1Database,
  };
  await expect(
    saveMapRevision(failing, {
      ownerId: "alice",
      mapId: m.id,
      baseVersion: 1,
      doc: m.doc,
      reason: "autosave",
      now: Date.now(),
    }),
  ).rejects.toThrow();
  expect(await versions(m.id)).toHaveLength(0);
  expect(
    ((await (await w.request(`/maps/${m.id}`)).json()) as any).map.version,
  ).toBe(1);
  const trashing = {
    ...w.env,
    DB: {
      prepare: db.prepare.bind(db),
      batch: async (statements: D1PreparedStatement[]) => {
        await db
          .prepare("UPDATE maps SET trashed_at=? WHERE id=?")
          .bind(Date.now(), m.id)
          .run();
        return db.batch(statements);
      },
    } as D1Database,
  };
  await expect(
    saveMapRevision(trashing, {
      ownerId: "alice",
      mapId: m.id,
      baseVersion: 1,
      doc: m.doc,
      reason: "autosave",
      now: Date.now(),
    }),
  ).rejects.toMatchObject({ status: 404 });
  expect(
    (
      await db
        .prepare("SELECT count(*) n FROM map_versions WHERE map_id=?")
        .bind(m.id)
        .first<any>()
    ).n,
  ).toBe(0);
});
it("upgrades an existing phase-six database without modifying documents, attachments or metadata", async () => {
  const { Miniflare } = await import("miniflare");
  const { readFile } = await import("node:fs/promises");
  const mf = new Miniflare({
    modules: true,
    script: "export default {fetch(){return new Response()}}",
    compatibilityDate: "2026-08-01",
    d1Databases: ["DB"],
  });
  try {
    const db = await mf.getD1Database("DB");
    const apply = async (file: string) => {
      for (const sql of (
        await readFile(
          new URL(`../../migrations/${file}`, import.meta.url),
          "utf8",
        )
      )
        .split(";")
        .map((x) => x.trim())
        .filter(Boolean))
        await db.prepare(sql).run();
    };
    await apply("0001_init.sql");
    await db
      .prepare("INSERT INTO users VALUES ('u','u@example.com','u','h','s',1,1)")
      .run();
    await db
      .prepare(
        "INSERT INTO maps(id,owner_id,title,doc,created_at,updated_at,version,starred,share_token) VALUES('legacy','u','old','{}',1,1,7,1,'token')",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO attachments VALUES('a','legacy','maps/legacy/x.png','image/png',1,1)",
      )
      .run();
    const before = await db.prepare("SELECT * FROM maps").all();
    await apply("0002_map_versions.sql");
    expect((await db.prepare("SELECT * FROM maps").all()).results).toEqual(
      before.results,
    );
    expect(
      (await db.prepare("SELECT * FROM attachments").all()).results,
    ).toHaveLength(1);
    expect(
      (await db.prepare("SELECT * FROM map_versions").all()).results,
    ).toHaveLength(0);
  } finally {
    await mf.dispose();
  }
});
it("legacy asset repair participates in checkpoints and rejects trashed maps", async () => {
  const { repairDocumentAssets } =
    await import("../../server/lib/documentAudit");
  const source = await create(),
    target = await create();
  const key = `maps/${source.id}/legacy.png`;
  await w.env.BUCKET.put(key, "image");
  await w.env.DB.prepare("INSERT INTO attachments VALUES(?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), source.id, key, "image/png", 5, Date.now())
    .run();
  target.doc.sheets[0].root.image = { key, width: 1, height: 1 };
  await w.env.DB.prepare("UPDATE maps SET doc=? WHERE id=?")
    .bind(JSON.stringify(target.doc), target.id)
    .run();
  expect(
    (await repairDocumentAssets(w.env, "alice", target.id, 1)).status,
  ).toBe("repaired");
  expect(await versions(target.id)).toHaveLength(1);
  await w.request(`/maps/${source.id}`, "DELETE");
  expect(
    (await repairDocumentAssets(w.env, "alice", source.id, 1)).status,
  ).toBe("not_found");
});
it("update, rename and restore racing on one base have exactly one winning write", async () => {
  const m = await create();
  await save(m, 1, Date.now());
  const old = (await versions(m.id))[0];
  const results = await Promise.all([
    w.request(`/maps/${m.id}`, "PATCH", {
      doc: { ...m.doc, title: "document write" },
      baseVersion: 2,
    }),
    w.request(`/maps/${m.id}`, "PATCH", {
      title: "rename write",
      baseVersion: 2,
    }),
    w.request(`/maps/${m.id}/versions/${old.id}/restore`, "POST", {
      baseVersion: 2,
    }),
  ]);
  expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  expect(results.filter((r) => r.status === 409)).toHaveLength(2);
  const latest = ((await (await w.request(`/maps/${m.id}`)).json()) as any).map;
  expect(latest.version).toBe(3);
  expect(latest.title).toBe(latest.doc.title);
  const checkpoints = await versions(m.id);
  expect(checkpoints.every((v: any) => v.sourceVersion < 3)).toBe(true);
});

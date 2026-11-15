import { beforeAll, afterAll, it, expect } from "vitest";
import { worker } from "../helpers/worker";
let w: Awaited<ReturnType<typeof worker>>;
beforeAll(async () => {
  w = await worker();
}, 30000);
afterAll(() => w?.close());
it("normalizes Unicode names, validates length, isolates owners and supports rename/delete", async () => {
  for (const kind of ["folders", "tags"]) {
    const r = await w.request(`/${kind}`, "POST", { name: "  Ｃafé  " });
    expect(r.status).toBe(201);
    const item = ((await r.json()) as any)[
      kind === "folders" ? "folder" : "tag"
    ];
    expect(item.name).toBe("Café");
    expect(
      (await w.request(`/${kind}`, "POST", { name: "cafe\u0301" })).status,
    ).toBe(409);
    for (const name of ["", " ".repeat(3), "x".repeat(61), "😀".repeat(61)])
      expect((await w.request(`/${kind}`, "POST", { name })).status).toBe(400);
    expect(
      (
        await w.request(
          `/${kind}/${item.id}`,
          "PATCH",
          { name: "Other" },
          "bob",
        )
      ).status,
    ).toBe(404);
    expect(
      (
        (await (
          await w.request(`/${kind}`, "GET", undefined, "bob")
        ).json()) as any
      )[kind],
    ).toEqual([]);
    expect(
      (await w.request(`/${kind}/${item.id}`, "PATCH", { name: "Renamed" }))
        .status,
    ).toBe(200);
    expect(
      (await w.request(`/${kind}/${item.id}`, "DELETE", undefined, "bob"))
        .status,
    ).toBe(404);
    expect((await w.request(`/${kind}/${item.id}`, "DELETE")).status).toBe(204);
  }
});
it("legacy defaults, duplicate inheritance, deletion preserves docs/version and purge cascades", async () => {
  const m = ((await (await w.request("/maps", "POST", {})).json()) as any).map;
  expect(m.folderId).toBe(null);
  expect(m.tags).toEqual([]);
  const f = (
    (await (
      await w.request("/folders", "POST", { name: "Project" })
    ).json()) as any
  ).folder;
  const t = (
    (await (await w.request("/tags", "POST", { name: "Label" })).json()) as any
  ).tag;
  await w.env.DB.prepare("UPDATE maps SET folder_id=? WHERE id=?")
    .bind(f.id, m.id)
    .run();
  await w.env.DB.prepare("INSERT INTO map_tags VALUES (?,?)")
    .bind(m.id, t.id)
    .run();
  const copy = (
    (await (await w.request(`/maps/${m.id}/duplicate`, "POST")).json()) as any
  ).map;
  expect(copy.folderId).toBe(f.id);
  expect(copy.tags).toEqual([t]);
  await w.request(`/folders/${f.id}`, "DELETE");
  await w.request(`/tags/${t.id}`, "DELETE");
  const after = ((await (await w.request(`/maps/${m.id}`)).json()) as any).map;
  expect(after.folderId).toBe(null);
  expect(after.tags).toEqual([]);
  expect(after.doc).toEqual(m.doc);
  expect(after.version).toBe(1);
  const retained = (
    (await (
      await w.request("/tags", "POST", { name: "Purge label" })
    ).json()) as any
  ).tag;
  await w.env.DB.prepare("INSERT INTO map_tags VALUES(?,?)")
    .bind(m.id, retained.id)
    .run();
  expect(
    (
      await w.env.DB.prepare("SELECT * FROM map_tags WHERE map_id=?")
        .bind(m.id)
        .all()
    ).results,
  ).toHaveLength(1);
  await w.request(`/maps/${m.id}`, "DELETE");
  await w.request(`/maps/${m.id}?purge=1`, "DELETE");
  expect(
    (
      await w.env.DB.prepare("SELECT * FROM map_tags WHERE map_id=?")
        .bind(m.id)
        .all()
    ).results,
  ).toEqual([]);
});
it("upgrades a populated phase8 DB without modifying doc, history or attachments", async () => {
  const old = await worker(false);
  try {
    await old.env.DB.prepare(
      `INSERT INTO maps(id,owner_id,title,doc,version,created_at,updated_at) VALUES('legacy','alice','old','{"schemaVersion":1}',7,1,2)`,
    ).run();
    await old.env.DB.prepare(
      `INSERT INTO map_versions VALUES('v','legacy',6,'old','{}',1,'autosave')`,
    ).run();
    await old.env.DB.prepare(
      `INSERT INTO attachments VALUES('a','legacy','maps/legacy/a','image/png',1,1)`,
    ).run();
    const before = await old.env.DB.prepare("SELECT * FROM maps").first<any>();
    const { readFile } = await import("node:fs/promises");
    for (const sql of (
      await readFile("migrations/0003_workspace_organization.sql", "utf8")
    )
      .split(";")
      .map((x) => x.trim())
      .filter(Boolean))
      await old.env.DB.prepare(sql).run();
    expect(await old.env.DB.prepare("SELECT * FROM maps").first()).toEqual({
      ...before,
      folder_id: null,
    });
    expect(
      (await old.env.DB.prepare("SELECT * FROM map_versions").all()).results,
    ).toHaveLength(1);
    expect(
      (await old.env.DB.prepare("SELECT * FROM attachments").all()).results,
    ).toHaveLength(1);
  } finally {
    await old.close();
  }
});

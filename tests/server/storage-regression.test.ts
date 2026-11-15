import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../../server/index";
import { runMaintenance } from "../../server/lib/maintenance";
import { createEnvironment } from "./helpers/environment";
import type { Doc } from "../../shared/doc";

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach((close) => close()); vi.restoreAllMocks(); });
async function setup() {
  const fixture = await createEnvironment();
  cleanups.push(() => fixture.sqlite.close());
  const request = (path: string, method = "GET", body?: unknown) => app.request(`http://localhost/api/${path}`, {
    method, headers: { cookie: "oxymind_session=test-token", ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }, fixture.env);
  const response = await request("maps", "POST", { title: "Original" });
  const { map } = await response.json() as { map: { id: string; doc: Doc } };
  return { ...fixture, request, map };
}
async function imageFixture() {
  const fixture = await setup();
  const { map, env, sqlite, request } = fixture;
  const key = `maps/${map.id}/original.png`;
  await env.BUCKET.put(key, new Uint8Array([137, 80, 78, 71]), { httpMetadata: { contentType: "image/png" } });
  sqlite.prepare("INSERT INTO attachments VALUES (?, ?, ?, ?, ?, ?)").run("attachment", map.id, key, "image/png", 4, Date.now());
  map.doc.sheets[0]!.root.image = { key, width: 100, height: 100 };
  // One attachment referenced by multiple topics and sheets must be copied once.
  const secondSheet = structuredClone(map.doc.sheets[0]!);
  secondSheet.id = "second";
  secondSheet.root.id = "second-root";
  map.doc.sheets.push(secondSheet);
  expect((await request(`maps/${map.id}`, "PATCH", { doc: map.doc, baseVersion: 1 })).status).toBe(200);
  return { ...fixture, key };
}

describe("duplicate map images", () => {
  it("serves copied images publicly and retains them after purging the original", async () => {
    const { request, map, sqlite, key } = await imageFixture();
    const response = await request(`maps/${map.id}/duplicate`, "POST");
    expect(response.status).toBe(201);
    const { map: copy } = await response.json() as { map: { id: string; doc: Doc } };
    const copiedKey = copy.doc.sheets[0]!.root.image!.key;
    expect(copiedKey).not.toBe(key);
    expect(copy.doc.sheets[1]!.root.image!.key).toBe(copiedKey);
    expect(sqlite.prepare("SELECT * FROM attachments WHERE map_id = ?").all(copy.id)).toHaveLength(1);
    const { token } = await (await request(`maps/${copy.id}/share`, "POST")).json() as { token: string };
    expect((await request(`share/${token}/files/${copiedKey}`)).status).toBe(200);
    await request(`maps/${map.id}`, "DELETE");
    await request(`maps/${map.id}?purge=1`, "DELETE");
    const image = await request(`files/${copiedKey}`);
    expect(image.status).toBe(200);
    expect([...new Uint8Array(await image.arrayBuffer())]).toEqual([137, 80, 78, 71]);
    expect((await request(`share/${token}/files/${copiedKey}`)).status).toBe(200);
  });
  it("does not create a partial duplicate when copying an image fails", async () => {
    const { request, map, sqlite, hooks } = await imageFixture();
    hooks.failPut = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await request(`maps/${map.id}/duplicate`, "POST")).status).toBe(500);
    expect(sqlite.prepare("SELECT * FROM maps").all()).toHaveLength(1);
  });
  it("cleans copied objects if the database transaction fails", async () => {
    const { request, map, sqlite, objects, key } = await imageFixture();
    sqlite.exec(`CREATE TRIGGER reject_copy BEFORE INSERT ON maps
      WHEN NEW.title LIKE 'Copy of %' BEGIN SELECT RAISE(ABORT, 'DB unavailable'); END`);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await request(`maps/${map.id}/duplicate`, "POST")).status).toBe(500);
    expect(sqlite.prepare("SELECT * FROM maps").all()).toHaveLength(1);
    expect(sqlite.prepare("SELECT * FROM attachments").all()).toHaveLength(1);
    expect([...objects.keys()]).toEqual([key]);
  });
});

describe("orphan cleanup", () => {
  it.each(["maps/new/image.png", "thumbs/new.png"])("preserves an in-flight upload before its DB write: %s", async (key) => {
    const { env, objects, hooks } = await setup();
    hooks.beforeList = () => { hooks.beforeList = undefined; objects.set(key, { bytes: new Uint8Array([1]), uploaded: new Date() }); };
    await runMaintenance(env);
    expect(objects.has(key)).toBe(true);
  });
  it("removes old orphaned objects but keeps referenced images and thumbnails", async () => {
    const { env, objects, sqlite, map, key } = await imageFixture();
    const old = new Date(Date.now() - 2 * 86_400_000);
    objects.get(key)!.uploaded = old;
    for (const item of ["maps/missing/old.png", "thumbs/missing.png", `thumbs/${map.id}.png`]) objects.set(item, { bytes: new Uint8Array([1]), uploaded: old });
    sqlite.prepare("UPDATE maps SET thumbnail_key = ? WHERE id = ?").run(`thumbs/${map.id}.png`, map.id);
    await runMaintenance(env);
    expect([...objects.keys()].sort()).toEqual([key, `thumbs/${map.id}.png`].sort());
  });
  it("rechecks references added after the cleanup snapshot", async () => {
    const { env, objects, hooks, sqlite, map } = await setup();
    const key = `maps/${map.id}/late.png`;
    hooks.beforeList = () => {
      hooks.beforeList = undefined;
      objects.set(key, { bytes: new Uint8Array([1]), uploaded: new Date(Date.now() - 2 * 86_400_000) });
      sqlite.prepare("INSERT INTO attachments VALUES (?, ?, ?, ?, ?, ?)").run("late", map.id, key, "image/png", 1, Date.now());
    };
    await runMaintenance(env);
    expect(objects.has(key)).toBe(true);
  });
});

it("runs maintenance through the default Worker's scheduled handler", async () => {
  const { env, sqlite } = await setup();
  sqlite.prepare("UPDATE sessions SET expires_at = 0").run();
  const worker = app as unknown as ExportedHandler;
  expect(worker.scheduled).toBeTypeOf("function");
  const pending: Promise<unknown>[] = [];
  await worker.scheduled!({} as ScheduledController, env, { waitUntil: (promise: Promise<unknown>) => pending.push(promise) } as unknown as ExecutionContext);
  await Promise.all(pending);
  expect(sqlite.prepare("SELECT * FROM sessions").all()).toHaveLength(0);
});

describe("purge and restore ordering", () => {
  it("preserves assets when restore wins after the maintenance candidate snapshot", async () => {
    const { env, sqlite, request, map, key, objects } = await imageFixture();
    sqlite.prepare("UPDATE maps SET trashed_at=? WHERE id=?").run(Date.now() - 31 * 86400000, map.id);
    const prepare = env.DB.prepare.bind(env.DB);
    vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
      const statement = prepare(sql);
      if (sql.includes("ORDER BY trashed_at ASC")) {
        const all = statement.all.bind(statement);
        statement.all = (async () => {
          const snapshot = await all();
          expect((await request(`maps/${map.id}/restore`, "POST")).status).toBe(204);
          return snapshot;
        }) as typeof statement.all;
      }
      return statement;
    });
    await runMaintenance(env);
    expect((await request(`maps/${map.id}`)).status).toBe(200);
    expect((await request(`files/${key}`)).status).toBe(200);
    expect(objects.has(key)).toBe(true);
    expect(sqlite.prepare("SELECT * FROM attachments WHERE map_id=?").all(map.id)).toHaveLength(1);
  });

  it.each(["maintenance", "explicit"])("%s prevents restore once storage cleanup starts and cascades dependents", async (mode) => {
    const { env, sqlite, request, map, key, objects } = await imageFixture();
    sqlite.prepare("UPDATE maps SET trashed_at=? WHERE id=?").run(Date.now() - 31 * 86400000, map.id);
    const list = env.BUCKET.list.bind(env.BUCKET);
    let attempted = false;
    vi.spyOn(env.BUCKET, "list").mockImplementation(async (options) => {
      if (!attempted && options?.prefix === `maps/${map.id}/`) {
        attempted = true;
        expect((await request(`maps/${map.id}/restore`, "POST")).status).toBe(404);
      }
      return list(options);
    });
    if (mode === "maintenance") await runMaintenance(env);
    else expect((await request(`maps/${map.id}?purge=1`, "DELETE")).status).toBe(204);
    expect(attempted).toBe(true);
    expect(objects.has(key)).toBe(false);
    expect(sqlite.prepare("SELECT * FROM maps WHERE id=?").all(map.id)).toHaveLength(0);
    expect(sqlite.prepare("SELECT * FROM attachments WHERE map_id=?").all(map.id)).toHaveLength(0);
    expect(sqlite.prepare("SELECT * FROM map_versions WHERE map_id=?").all(map.id)).toHaveLength(0);
  });
});

it.each(["maintenance", "explicit"])("%s storage failures leave only orphans that a later sweep removes", async (mode) => {
  const { env, sqlite, request, map, key, objects } = await imageFixture();
  const thumbnail = `thumbs/${map.id}.png`;
  await env.BUCKET.put(thumbnail, new Uint8Array([1]));
  sqlite.prepare("UPDATE maps SET trashed_at=?,thumbnail_key=? WHERE id=?").run(Date.now() - 31 * 86400000, thumbnail, map.id);
  const fail = vi.spyOn(env.BUCKET, "delete").mockRejectedValue(new Error("R2 unavailable"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  if (mode === "maintenance") await runMaintenance(env);
  else expect((await request(`maps/${map.id}?purge=1`, "DELETE")).status).toBe(204);
  expect((await request(`maps/${map.id}/restore`, "POST")).status).toBe(404);
  expect(sqlite.prepare("SELECT * FROM attachments WHERE map_id=?").all(map.id)).toHaveLength(0);
  expect(objects.has(key)).toBe(true);
  expect(objects.has(thumbnail)).toBe(true);
  fail.mockRestore();
  for (const object of objects.values()) object.uploaded = new Date(Date.now() - 2 * 86400000);
  await runMaintenance(env);
  expect(objects.has(key)).toBe(false);
  expect(objects.has(thumbnail)).toBe(false);
});

it.each(["maintenance", "explicit"])("%s database failure preserves the trashed map and assets", async (mode) => {
  const { env, sqlite, request, map, key, objects } = await imageFixture();
  sqlite.prepare("UPDATE maps SET trashed_at=? WHERE id=?").run(Date.now() - 31 * 86400000, map.id);
  sqlite.exec("CREATE TRIGGER reject_purge BEFORE DELETE ON maps BEGIN SELECT RAISE(ABORT, 'DB unavailable'); END");
  vi.spyOn(console, "error").mockImplementation(() => {});
  if (mode === "maintenance") await expect(runMaintenance(env)).rejects.toThrow("DB unavailable");
  else expect((await request(`maps/${map.id}?purge=1`, "DELETE")).status).toBe(500);
  expect(objects.has(key)).toBe(true);
  expect((await request(`maps/${map.id}/restore`, "POST")).status).toBe(204);
  expect((await request(`files/${key}`)).status).toBe(200);
});

it("explicit purge leaves a map intact when restore wins immediately before its conditional delete", async () => {
  const { env, sqlite, request, map, key } = await imageFixture();
  await request(`maps/${map.id}`, "DELETE");
  const prepare = env.DB.prepare.bind(env.DB);
  let restored: number | undefined;
  vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
    const statement = prepare(sql);
    if (sql.startsWith("DELETE FROM maps")) {
      const run = statement.run.bind(statement);
      statement.run = async () => {
        restored = (await request(`maps/${map.id}/restore`, "POST")).status;
        return run();
      };
    }
    return statement;
  });
  expect((await request(`maps/${map.id}?purge=1`, "DELETE")).status).toBe(404);
  expect(restored).toBe(204);
  expect((await request(`files/${key}`)).status).toBe(200);
  expect(sqlite.prepare("SELECT * FROM attachments WHERE map_id=?").all(map.id)).toHaveLength(1);
});

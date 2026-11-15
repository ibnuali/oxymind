import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { worker } from "../helpers/worker";
import { richDoc } from "../fixtures/documents";
import { insertMapStatement } from "../../server/lib/maps";
import { cloneMapAssets, cleanupStagedKeys } from "../../server/lib/mapAssets";
import {
  auditDocuments,
  repairDocumentAssets,
} from "../../server/lib/documentAudit";
import { runMaintenance } from "../../server/lib/maintenance";
let w: Awaited<ReturnType<typeof worker>>;
beforeAll(async () => {
  w = await worker();
}, 30000);
afterAll(async () => w?.close());
async function seed(id: string, owner = "alice", imageKey?: string) {
  const doc = richDoc();
  doc.id = id;
  if (imageKey)
    doc.sheets[0]!.root.image = { key: imageKey, width: 10, height: 20 };
  await insertMapStatement(w.env.DB, {
    id,
    ownerId: owner,
    doc,
    now: Date.now(),
  }).run();
  return doc;
}
async function asset(map: string, key: string) {
  await w.env.BUCKET.put(key, "binary", {
    httpMetadata: { contentType: "image/png" },
  });
  await w.env.DB.prepare("INSERT INTO attachments VALUES (?,?,?,?,?,?)")
    .bind(key, map, key, "image/png", 6, Date.now())
    .run();
}
it("duplicates binary independently; purge of source leaves target readable", async () => {
  const d = await seed("source", "alice", "maps/source/a.png");
  await asset("source", "maps/source/a.png");
  const response = await w.request("/maps/source/duplicate", "POST");
  expect(response.status).toBe(201);
  const { map } = (await response.json()) as any;
  const key = map.doc.sheets[0].root.image.key;
  expect(key).not.toBe(d.sheets[0]!.root.image!.key);
  expect(await (await w.env.BUCKET.get(key))!.text()).toBe("binary");
  await w.request("/maps/source", "DELETE");
  expect((await w.request("/maps/source?purge=1", "DELETE")).status).toBe(204);
  expect(await w.env.BUCKET.get("maps/source/a.png")).toBeNull();
  expect((await w.request(`/files/${key}`)).status).toBe(200);
});
it("compensates partial R2 staging after copy failure", async () => {
  const d = await seed("copyfail", "alice", "maps/copyfail/a.png");
  d.sheets[0]!.root.children[0]!.image = {
    key: "maps/copyfail/b.png",
    width: 1,
    height: 1,
  };
  await asset("copyfail", "maps/copyfail/a.png");
  await asset("copyfail", "maps/copyfail/b.png");
  const get = w.env.BUCKET.get.bind(w.env.BUCKET);
  let calls = 0;
  const failingBucket = new Proxy(w.env.BUCKET, {
    get(target, prop) {
      if (prop === "get")
        return (...args: any[]) => {
          if (++calls === 2) throw new Error("copy failed");
          return (get as any)(...args);
        };
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  await expect(
    cloneMapAssets(
      { ...w.env, BUCKET: failingBucket },
      "copyfail",
      "failed",
      d,
    ),
  ).rejects.toThrow("copy failed");
  expect(
    (await w.env.BUCKET.list({ prefix: "maps/failed/" })).objects,
  ).toHaveLength(0);
});
it("rolls back map + attachments and cleans R2 when D1 batch fails", async () => {
  await seed("dbfail", "alice", "maps/dbfail/a.png");
  await asset("dbfail", "maps/dbfail/a.png");
  await w.env.DB.prepare(
    "CREATE TRIGGER fail_attachment BEFORE INSERT ON attachments WHEN NEW.map_id != 'dbfail' BEGIN SELECT RAISE(ABORT, 'injected failure'); END",
  ).run();
  const originalKeys = (await w.env.BUCKET.list()).objects.map((o) => o.key);
  const before = await w.env.DB.prepare(
    "SELECT count(*) AS n FROM maps",
  ).first<any>();
  const r = await w.request("/maps/dbfail/duplicate", "POST");
  expect(r.status).toBe(500);
  expect(
    (await w.env.DB.prepare("SELECT count(*) AS n FROM maps").first<any>()).n,
  ).toBe(before.n);
  const keys = (await w.env.BUCKET.list()).objects.map((o) => o.key);
  expect(keys).toEqual(originalKeys);
  await w.env.DB.prepare("DROP TRIGGER fail_attachment").run();
});
it("audits legacy references without content and repairs only same-owner assets using CAS", async () => {
  await seed("origin");
  await asset("origin", "maps/origin/a.png");
  const legacy = await seed("legacy", "alice", "maps/origin/a.png");
  await seed("foreign", "bob", "maps/origin/a.png");
  const report = await auditDocuments(w.env, "alice");
  expect(JSON.stringify(report)).not.toContain("https://example.com");
  expect(
    report
      .find((r) => r.id === "legacy")!
      .issues.some((i) => i.code === "IMAGE_NOT_OWNED"),
  ).toBe(true);
  expect((await repairDocumentAssets(w.env, "bob", "foreign", 1)).status).toBe(
    "unrepairable",
  );
  expect((await repairDocumentAssets(w.env, "alice", "legacy", 0)).status).toBe(
    "stale",
  );
  expect((await repairDocumentAssets(w.env, "alice", "legacy", 1)).status).toBe(
    "repaired",
  );
  const row = await w.env.DB.prepare("SELECT doc,version FROM maps WHERE id=?")
    .bind("legacy")
    .first<any>();
  expect(row.version).toBe(2);
  expect(JSON.parse(row.doc).sheets[0].root.image.key).not.toBe(
    legacy.sheets[0]!.root.image!.key,
  );
  expect((await repairDocumentAssets(w.env, "alice", "legacy", 2)).status).toBe(
    "unchanged",
  );
});
it("reports structural violations and missing binaries without truncating data", async () => {
  const doc = await seed("invalid");
  doc.sheets[0]!.root.children[0]!.id = "root";
  await w.env.DB.prepare("UPDATE maps SET doc=? WHERE id=?")
    .bind(JSON.stringify(doc), "invalid")
    .run();
  await seed("missing", "alice", "maps/missing/no.png");
  await w.env.DB.prepare("INSERT INTO attachments VALUES (?,?,?,?,?,?)")
    .bind(
      "missing",
      "missing",
      "maps/missing/no.png",
      "image/png",
      1,
      Date.now(),
    )
    .run();
  expect(
    (await repairDocumentAssets(w.env, "alice", "missing", 1)).status,
  ).toBe("unrepairable");
  expect(
    (await repairDocumentAssets(w.env, "alice", "invalid", 1)).status,
  ).toBe("unrepairable");
  expect(
    (await auditDocuments(w.env, "alice"))
      .find((r) => r.id === "invalid")!
      .issues.some((i) => i.code === "DUPLICATE_ID"),
  ).toBe(true);
});
it("retains newly staged orphans for 24h and eventually cleans old ones", async () => {
  await w.env.BUCKET.put("maps/staged/new.png", "new");
  await w.env.BUCKET.put("thumbs/staged.png", "new");
  await runMaintenance(w.env);
  expect(await w.env.BUCKET.get("maps/staged/new.png")).not.toBeNull();
  expect(await w.env.BUCKET.get("thumbs/staged.png")).not.toBeNull();
  const now = Date.now();
  const spy = vi
    .spyOn(Date, "now")
    .mockReturnValue(now + 24 * 60 * 60 * 1000 + 10000);
  await runMaintenance(w.env);
  spy.mockRestore();
  expect(await w.env.BUCKET.get("maps/staged/new.png")).toBeNull();
  await cleanupStagedKeys(w.env.BUCKET, ["maps/staged/new.png"]);
});
it("repair loses a concurrent CAS without attachment rows or staged objects", async () => {
  await seed("race-origin");
  await asset("race-origin", "maps/race-origin/a.png");
  const doc = await seed("race-target", "alice", "maps/race-origin/a.png");
  const originalBatch = w.env.DB.batch.bind(w.env.DB);
  const racingDb = new Proxy(w.env.DB, {
    get(target, prop) {
      if (prop === "batch")
        return async (statements: D1PreparedStatement[]) => {
          await w.env.DB.prepare("UPDATE maps SET version=2 WHERE id=?")
            .bind("race-target")
            .run();
          return originalBatch(statements);
        };
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const result = await repairDocumentAssets(
    { ...w.env, DB: racingDb },
    "alice",
    "race-target",
    1,
  );
  expect(result.status).toBe("stale");
  expect(
    (await w.env.BUCKET.list({ prefix: "maps/race-target/" })).objects,
  ).toHaveLength(0);
  expect(
    (
      await w.env.DB.prepare(
        "SELECT count(*) AS n FROM attachments WHERE map_id=?",
      )
        .bind("race-target")
        .first<any>()
    ).n,
  ).toBe(0);
  expect(
    (
      await w.env.DB.prepare("SELECT doc FROM maps WHERE id=?")
        .bind("race-target")
        .first<any>()
    ).doc,
  ).toBe(JSON.stringify(doc));
});
it("maintenance during staging preserves the copy until attachments commit", async () => {
  const doc = await seed("cron-source", "alice", "maps/cron-source/a.png");
  await asset("cron-source", "maps/cron-source/a.png");
  const cloned = await cloneMapAssets(w.env, "cron-source", "cron-target", doc);
  await runMaintenance(w.env);
  expect(await w.env.BUCKET.get(cloned.stagedKeys[0]!)).not.toBeNull();
  await cleanupStagedKeys(w.env.BUCKET, cloned.stagedKeys);
});
it("compensates staged repair assets when the D1 transaction aborts", async () => {
  await seed("repair-db-source");
  await asset("repair-db-source", "maps/repair-db-source/a.png");
  const before = await seed(
    "repair-db-target",
    "alice",
    "maps/repair-db-source/a.png",
  );
  await w.env.DB.prepare(
    "CREATE TRIGGER fail_repair BEFORE INSERT ON attachments WHEN NEW.map_id = 'repair-db-target' BEGIN SELECT RAISE(ABORT, 'injected repair failure'); END",
  ).run();
  await expect(
    repairDocumentAssets(w.env, "alice", "repair-db-target", 1),
  ).rejects.toThrow();
  await w.env.DB.prepare("DROP TRIGGER fail_repair").run();
  const row = await w.env.DB.prepare("SELECT doc,version FROM maps WHERE id=?")
    .bind("repair-db-target")
    .first<any>();
  expect(row.doc).toBe(JSON.stringify(before));
  expect(row.version).toBe(1);
  expect(
    (await w.env.BUCKET.list({ prefix: "maps/repair-db-target/" })).objects,
  ).toHaveLength(0);
});
it("maintenance closes a compensation failure after grace; cleanup is idempotent", async () => {
  await w.env.BUCKET.put("maps/cleanup-failed/a", "orphan");
  const failingBucket = new Proxy(w.env.BUCKET, {
    get(target, prop) {
      if (prop === "delete")
        return async () => {
          throw new Error("delete unavailable");
        };
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  await cleanupStagedKeys(failingBucket, ["maps/cleanup-failed/a"]);
  expect(await w.env.BUCKET.get("maps/cleanup-failed/a")).not.toBeNull();
  const spy = vi
    .spyOn(Date, "now")
    .mockReturnValue(Date.now() + 86400000 + 10000);
  try {
    await runMaintenance(w.env);
  } finally {
    spy.mockRestore();
  }
  expect(await w.env.BUCKET.get("maps/cleanup-failed/a")).toBeNull();
  await cleanupStagedKeys(w.env.BUCKET, ["maps/cleanup-failed/a"]);
});

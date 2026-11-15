import { URL } from "node:url";
import { beforeAll, afterAll, beforeEach, expect, test } from "vitest";
import { worker } from "../helpers/worker";
import {
  reserveAiAttempt,
  releaseAiAttempt,
  aiRemaining,
} from "../../server/lib/ai/usage";
let w: Awaited<ReturnType<typeof worker>>;
const now = Date.parse("2026-11-16T23:59:59.999Z"),
  day = "2026-11-16";
beforeAll(async () => {
  w = await worker();
}, 30000);
afterAll(async () => w?.close());
beforeEach(async () => {
  await w.env.DB.batch([
    w.env.DB.prepare("DELETE FROM ai_usage"),
    w.env.DB.prepare("DELETE FROM ai_leases"),
  ]);
});
async function seed(scope: string, n: number) {
  await w.env.DB.prepare("INSERT INTO ai_usage VALUES (?,?,?)")
    .bind(scope, day, n)
    .run();
}
test("atomic concurrent user last slot admits one and counts both scopes once", async () => {
  await seed("user:alice", 19);
  const r = await Promise.allSettled([
    reserveAiAttempt(w.env.DB, "alice", "a", now),
    reserveAiAttempt(w.env.DB, "alice", "b", now),
  ]);
  expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(await aiRemaining(w.env.DB, "alice", now)).toBe(0);
  expect(
    (
      await w.env.DB.prepare(
        "SELECT attempts FROM ai_usage WHERE scope='global'",
      ).first()
    )?.attempts,
  ).toBe(1);
});
test("atomic concurrent global last slot admits exactly one user", async () => {
  await seed("global", 199);
  const r = await Promise.allSettled([
    reserveAiAttempt(w.env.DB, "alice", "a", now),
    reserveAiAttempt(w.env.DB, "bob", "b", now),
  ]);
  expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(
    (
      await w.env.DB.prepare(
        "SELECT SUM(attempts) AS n FROM ai_usage WHERE scope!='global'",
      ).first()
    )?.n,
  ).toBe(1);
  await expect(reserveAiAttempt(w.env.DB, "third", "c", now)).rejects.toThrow();
});
test("active lease blocks without consuming, expiry and matching release protect new requests", async () => {
  await reserveAiAttempt(w.env.DB, "alice", "old", now - 60000);
  await reserveAiAttempt(w.env.DB, "alice", "new", now);
  await releaseAiAttempt(w.env.DB, "alice", "old");
  await expect(
    reserveAiAttempt(w.env.DB, "alice", "blocked", now + 1),
  ).rejects.toThrow();
  expect(await aiRemaining(w.env.DB, "alice", now)).toBe(18);
  await releaseAiAttempt(w.env.DB, "alice", "new");
  expect(await reserveAiAttempt(w.env.DB, "alice", "next", now + 1)).toEqual({
    remainingToday: 19,
  }); // new UTC day
});
test("20th allowed, 21st denied after release; UTC day resets without resetting lease", async () => {
  await seed("user:alice", 19);
  await reserveAiAttempt(w.env.DB, "alice", "20", now);
  await expect(
    reserveAiAttempt(w.env.DB, "alice", "21", now + 1),
  ).rejects.toThrow();
  await releaseAiAttempt(w.env.DB, "alice", "20");
  await expect(
    reserveAiAttempt(w.env.DB, "alice", "21", now),
  ).rejects.toThrow();
  expect(
    await reserveAiAttempt(w.env.DB, "alice", "tomorrow", now + 1),
  ).toEqual({ remainingToday: 19 });
});
test("migration upgrades empty and populated predecessor schemas without changing saved maps", async () => {
  const { readFile } = await import("node:fs/promises");
  const sql = await readFile(
    new URL("../../migrations/0004_ai_usage.sql", import.meta.url),
    "utf8",
  );
  for (const populated of [false, true]) {
    const old = await worker(true, false);
    try {
      let map: any;
      if (populated) {
        map = ((await (await old.request("/maps", "POST", {})).json()) as any)
          .map;
        await old.env.BUCKET.put(`maps/${map.id}/asset`, "binary");
      }
      for (const statement of sql
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean))
        await old.env.DB.prepare(statement).run();
      expect(await reserveAiAttempt(old.env.DB, "alice", "first", now)).toEqual(
        { remainingToday: 19 },
      );
      if (map) {
        expect(
          ((await (await old.request(`/maps/${map.id}`)).json()) as any).map
            .doc,
        ).toEqual(map.doc);
        expect(
          await (await old.env.BUCKET.get(`maps/${map.id}/asset`))?.text(),
        ).toBe("binary");
      }
    } finally {
      await old.close();
    }
  }
});
test("maintenance removes expired leases and usage older than 30 UTC days only", async () => {
  const { runMaintenance } = await import("../../server/lib/maintenance");
  const today = Date.now(),
    cutoff = new Date(today - 30 * 86400000).toISOString().slice(0, 10);
  await w.env.DB.batch([
    w.env.DB.prepare("INSERT INTO ai_usage VALUES ('global','2000-01-01',200)"),
    w.env.DB.prepare("INSERT INTO ai_usage VALUES ('global',?,1)").bind(cutoff),
    w.env.DB.prepare("INSERT INTO ai_leases VALUES ('alice','expired',?)").bind(
      today - 1,
    ),
    w.env.DB.prepare("INSERT INTO ai_leases VALUES ('bob','active',?)").bind(
      today + 60000,
    ),
  ]);
  await runMaintenance(w.env);
  expect(
    (await w.env.DB.prepare("SELECT day_utc FROM ai_usage").all()).results,
  ).toEqual([{ day_utc: cutoff }]);
  expect(
    (await w.env.DB.prepare("SELECT request_id FROM ai_leases").all()).results,
  ).toEqual([{ request_id: "active" }]);
});
test("reusing an active request identity cannot charge a denied reservation", async () => {
  await reserveAiAttempt(w.env.DB, "alice", "same", now);
  await expect(
    reserveAiAttempt(w.env.DB, "alice", "same", now),
  ).rejects.toThrow();
  expect(await aiRemaining(w.env.DB, "alice", now)).toBe(19);
});

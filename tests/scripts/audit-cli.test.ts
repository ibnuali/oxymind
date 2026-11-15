import { richDoc } from "../fixtures/documents";
import { it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare } from "miniflare";
it("runs read-only by default on real local persisted D1/R2; requires explicit repair", async () => {
  const state = await mkdtemp(join(tmpdir(), "phase7-audit-"));
  try {
    const mf = new Miniflare({
      modules: true,
      script: "export default {fetch(){return new Response()}}",
      compatibilityDate: "2026-08-01",
      d1Databases: { DB: "audit" },
      r2Buckets: { BUCKET: "assets" },
      d1Persist: join(state, "d1"),
      r2Persist: join(state, "r2"),
    });
    const db = await mf.getD1Database("DB");
    const migration =
      (await readFile("migrations/0001_init.sql", "utf8")) +
      (await readFile("migrations/0002_map_versions.sql", "utf8"));
    for (const sql of migration
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean))
      await db.prepare(sql).run();
    await db
      .prepare("INSERT INTO users VALUES (?,?,?,?,?,?,?)")
      .bind("owner", "o@example.com", "Owner", "h", "s", 1, 1)
      .run();
    await db
      .prepare(
        "INSERT INTO maps (id,owner_id,title,doc,created_at,updated_at) VALUES (?,?,?,?,?,?)",
      )
      .bind(
        "legacy",
        "owner",
        "Secret title",
        '{"secret":"Never print this"}',
        1,
        1,
      )
      .run();
    const doc = richDoc();
    doc.id = "origin";
    await db
      .prepare(
        "INSERT INTO maps (id,owner_id,title,doc,created_at,updated_at) VALUES (?,?,?,?,?,?)",
      )
      .bind("origin", "owner", "Origin", JSON.stringify(doc), 1, 1)
      .run();
    doc.id = "old-copy";
    doc.sheets[0]!.root.image = { key: "maps/origin/a", width: 1, height: 1 };
    await db
      .prepare(
        "INSERT INTO maps (id,owner_id,title,doc,created_at,updated_at) VALUES (?,?,?,?,?,?)",
      )
      .bind("old-copy", "owner", "Copy", JSON.stringify(doc), 1, 1)
      .run();
    await db
      .prepare("INSERT INTO attachments VALUES (?,?,?,?,?,?)")
      .bind("a", "origin", "maps/origin/a", "image/png", 6, 1)
      .run();
    const bucket = await mf.getR2Bucket("BUCKET");
    await bucket.put("maps/origin/a", "binary");
    await mf.dispose();
    const args = [
      "scripts/audit-documents.ts",
      "--state",
      state,
      "--database",
      "audit",
      "--bucket",
      "assets",
      "--owner",
      "owner",
    ];
    const result = spawnSync("bun", args, { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.find((r: any) => r.id === "legacy")).toBeDefined();
    expect(report[0].issues.length).toBeGreaterThan(0);
    expect(result.stdout).not.toContain("Never print this");
    expect(result.stdout).not.toContain("Secret title");
    const unsafe = spawnSync("bun", [...args, "--repair"], {
      encoding: "utf8",
    });
    expect(unsafe.status).toBe(1);
    const unchanged = spawnSync("bun", args, { encoding: "utf8" });
    expect(
      JSON.parse(unchanged.stdout).find((r: any) => r.id === "old-copy")
        .version,
    ).toBe(1);
    const repaired = spawnSync(
      "bun",
      [...args, "--repair", "--map", "old-copy", "--version", "1"],
      { encoding: "utf8" },
    );
    expect(repaired.status, repaired.stderr).toBe(0);
    expect(JSON.parse(repaired.stdout).status).toBe("repaired");
    const after = spawnSync("bun", args, { encoding: "utf8" });
    const record = JSON.parse(after.stdout).find(
      (r: any) => r.id === "old-copy",
    );
    expect(record.version).toBe(2);
    expect(record.issues).toEqual([]);
  } finally {
    await rm(state, { recursive: true, force: true });
  }
}, 30000);

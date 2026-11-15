import { URL } from "node:url";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import type { AppEnv } from "../../server/env";
import app from "../../server";
import { sha256Base64Url } from "../../server/lib/crypto";
export async function worker(organization = true, ai = true) {
  const mf = new Miniflare({
    modules: true,
    script: 'export default {fetch(){return new Response("local")}}',
    compatibilityDate: "2026-08-01",
    d1Databases: { DB: "phase7" },
    r2Buckets: ["BUCKET"],
  });
  const env = {
    DB: await mf.getD1Database("DB"),
    BUCKET: await mf.getR2Bucket("BUCKET"),
    SESSION_SECRET: "local-test",
  } as unknown as AppEnv;
  for (const file of [
    "0001_init.sql",
    "0002_map_versions.sql",
    ...(organization ? ["0003_workspace_organization.sql"] : []),
    ...(ai ? ["0004_ai_usage.sql"] : []),
  ]) {
    const migration = await readFile(
      new URL(`../../migrations/${file}`, import.meta.url),
      "utf8",
    );
    for (const sql of migration
      .split(";")
      .map((x) => x.trim())
      .filter(Boolean))
      await env.DB.prepare(sql).run();
  }
  for (const id of ["alice", "bob"]) {
    await env.DB.prepare("INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(id, `${id}@example.com`, id, "hash", "salt", 1, Date.now())
      .run();
    await env.DB.prepare(
      "INSERT INTO sessions (id,user_id,token_hash,created_at,expires_at) VALUES (?,?,?,?,?)",
    )
      .bind(id, id, await sha256Base64Url(id), Date.now(), Date.now() + 1000000)
      .run();
  }
  return {
    env,
    mf,
    request: (
      path: string,
      method = "GET",
      body?: unknown,
      owner: string | null = "alice",
    ) =>
      app.request(
        `http://localhost/api${path}`,
        {
          method,
          headers: {
            ...(owner ? { cookie: `oxymind_session=${owner}` } : {}),
            "content-type": "application/json",
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        },
        env,
      ),
    close: () => mf.dispose(),
  };
}

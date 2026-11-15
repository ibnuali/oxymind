/// <reference types="node" />
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { URL } from "node:url";
import type { AppEnv } from "../../../server/env";
import { sha256Base64Url } from "../../../server/lib/crypto";

export async function createEnvironment() {
  const sqlite = new DatabaseSync(":memory:");
  const migrations = new URL("../../../migrations/", import.meta.url);
  for (const file of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(new URL(file, migrations), "utf8"));
  }
  const DB = {
    prepare(query: string) {
      let args: (string | number | null)[] = [];
      const statement = {
        bind(...values: typeof args) { args = values; return statement; },
        async first() { return sqlite.prepare(query).get(...args) ?? null; },
        async all() { return { results: sqlite.prepare(query).all(...args) }; },
        async run() { return { meta: { changes: Number(sqlite.prepare(query).run(...args).changes) } }; },
      };
      return statement;
    },
    async batch(statements: { run(): Promise<unknown> }[]) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) { sqlite.exec("ROLLBACK"); throw error; }
    },
  };
  const objects = new Map<string, { bytes: Uint8Array; uploaded: Date; httpMetadata?: R2HTTPMetadata }>();
  const hooks: { beforeList?: () => void; failPut?: boolean } = {};
  const BUCKET = {
    async put(key: string, body: ArrayBuffer | Uint8Array | ReadableStream, options?: R2PutOptions) {
      if (hooks.failPut) throw new Error("Storage unavailable");
      const bytes = new Uint8Array(await new Response(body).arrayBuffer());
      objects.set(key, { bytes, uploaded: new Date(), httpMetadata: options?.httpMetadata as R2HTTPMetadata });
    },
    async get(key: string) {
      const object = objects.get(key);
      return object ? { ...object, body: new Response(object.bytes).body, size: object.bytes.length, arrayBuffer: async () => new Response(object.bytes).arrayBuffer() } : null;
    },
    async delete(keys: string | string[]) { for (const key of [keys].flat()) objects.delete(key); },
    async list({ prefix }: { prefix: string }) {
      hooks.beforeList?.();
      return { objects: [...objects].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, uploaded: value.uploaded })), truncated: false };
    },
  };
  const now = Date.now();
  sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?)").run("user", "test@example.com", "Test", "hash", "salt", 1, now);
  sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?)").run("session", "user", await sha256Base64Url("test-token"), null, now, now + 600_000);
  return { env: { DB, BUCKET, SESSION_SECRET: "test" } as unknown as AppEnv, sqlite, objects, hooks };
}

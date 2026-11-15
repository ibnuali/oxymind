// Local administration only. Filesystem access to the persisted state is the
// authority; this is deliberately not reachable through an HTTP endpoint.
import { Miniflare } from "miniflare";
import { stat } from "node:fs/promises";
import { resolve, join } from "node:path";
import { parseArgs } from "node:util";
import {
  auditDocuments,
  repairDocumentAssets,
} from "../server/lib/documentAudit";
import type { AppEnv } from "../server/env";
async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      state: { type: "string" },
      database: { type: "string" },
      bucket: { type: "string" },
      owner: { type: "string" },
      repair: { type: "boolean", default: false },
      map: { type: "string" },
      version: { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(
      "Usage: bun run audit:documents --state DIR --database ID --bucket NAME --owner ID [--repair --map ID --version N]\nRead-only by default. Use an offline local copy of persisted Miniflare state; stop writers first. Repair uses CAS. No remote endpoint is exposed.",
    );
    return;
  }
  if (!values.state || !values.database || !values.bucket || !values.owner)
    throw new Error("Required: --state, --database, --bucket, --owner");
  const version = Number(values.version);
  if (
    values.repair &&
    (!values.map || !Number.isSafeInteger(version) || version < 1)
  )
    throw new Error(
      "--repair requires --map and a positive --version from a previous audit",
    );
  const state = resolve(values.state);
  if (!(await stat(state)).isDirectory())
    throw new Error("State must be an existing directory");
  const mf = new Miniflare({
    modules: true,
    script: 'export default {fetch(){return new Response("local audit only")}}',
    compatibilityDate: "2026-08-01",
    d1Databases: { DB: values.database },
    r2Buckets: { BUCKET: values.bucket },
    d1Persist: join(state, "d1"),
    r2Persist: join(state, "r2"),
  });
  try {
    const env = {
      DB: await mf.getD1Database("DB"),
      BUCKET: await mf.getR2Bucket("BUCKET"),
      SESSION_SECRET: "",
    } as unknown as AppEnv;
    const report = values.repair
      ? await repairDocumentAssets(env, values.owner, values.map!, version)
      : await auditDocuments(env, values.owner);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await mf.dispose();
  }
}
main().catch(() => {
  console.error(
    "Audit failed. Check arguments, local state bindings and database availability; no document data was printed. Use --help for usage.",
  );
  process.exitCode = 1;
});

import type { Doc } from "../../shared/doc";
import type { AppEnv } from "../env";
import { requireValidDoc } from "./createMapFromDoc";
import { assertMapImagesOwned } from "./mapAssets";
import { ApiError } from "./http";
import { first } from "./db";
import { newId } from "./ids";
export type SaveMapInput = {
  ownerId: string;
  mapId: string;
  baseVersion: number;
  doc: Doc;
  starred?: boolean;
  reason: "autosave" | "rename" | "restore";
  now: number;
};
// Shared transaction statements also support the legacy repair tool's staged attachment transaction.
export function mapRevisionStatements(
  db: D1Database,
  input: SaveMapInput,
  expectedDoc?: string,
) {
  const { ownerId, mapId, baseVersion, reason, now, doc } = input;
  const guard =
    "id = ? AND owner_id = ? AND version = ? AND trashed_at IS NULL" +
    (expectedDoc === undefined ? "" : " AND doc = ?");
  const guardArgs =
    expectedDoc === undefined
      ? [mapId, ownerId, baseVersion]
      : [mapId, ownerId, baseVersion, expectedDoc];
  return [
    db
      .prepare(
        `INSERT INTO map_versions(id,map_id,source_version,title,doc,created_at,reason)
   SELECT ?,id,version,title,doc,?,? FROM maps WHERE ${guard}
   AND (? = 'restore' OR NOT EXISTS (SELECT 1 FROM map_versions WHERE map_id = maps.id AND created_at > ?))
   ON CONFLICT(map_id,source_version) DO UPDATE SET created_at=excluded.created_at,reason=excluded.reason`,
      )
      .bind(newId("version"), now, reason, ...guardArgs, reason, now - 300000),
    db
      .prepare(
        `UPDATE maps SET doc=?,title=?,layout=?,starred=COALESCE(?,starred),updated_at=?,version=version+1,thumbnail_key=CASE WHEN ? = 'restore' THEN NULL ELSE thumbnail_key END WHERE ${guard}`,
      )
      .bind(
        JSON.stringify(doc),
        doc.title,
        doc.sheets[0]!.layout,
        input.starred === undefined ? null : input.starred ? 1 : 0,
        now,
        reason,
        ...guardArgs,
      ),
    db
      .prepare(
        `DELETE FROM map_versions WHERE changes() > 0 AND map_id=? AND (created_at < ? OR id NOT IN
   (SELECT id FROM map_versions WHERE map_id=? ORDER BY created_at DESC,id DESC LIMIT 20))`,
      )
      .bind(mapId, now - 30 * 86400000, mapId),
  ];
}
export async function saveMapRevision(env: AppEnv, input: SaveMapInput) {
  const { ownerId, mapId, baseVersion, now } = input;
  const doc = requireValidDoc(input.doc);
  if (doc.id !== mapId)
    throw new ApiError(
      400,
      "INVALID_DOCUMENT",
      "Document id must match the map id",
    );
  await assertMapImagesOwned(env.DB, mapId, doc);
  const results = await env.DB.batch(
    mapRevisionStatements(env.DB, { ...input, doc }),
  );
  if (!results[1]!.meta.changes) {
    const row = await first<{ version: number }>(
      env.DB,
      "SELECT version FROM maps WHERE id=? AND owner_id=? AND trashed_at IS NULL",
      mapId,
      ownerId,
    );
    if (!row) throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
    throw new ApiError(
      409,
      "VERSION_CONFLICT",
      "This map was updated in another session",
      { version: row.version },
    );
  }
  return { version: baseVersion + 1, updatedAt: now, title: doc.title };
}

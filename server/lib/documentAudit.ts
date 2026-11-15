import { mapRevisionStatements } from "./mapVersions";
import type { Doc } from "../../shared/doc";
import { validateDoc, type DocumentIssue } from "../../shared/validation";
import type { AppEnv } from "../env";
import { all, first } from "./db";
import { newId } from "./ids";
import {
  cleanupStagedKeys,
  documentImageKeys,
  replaceImageKeys,
  type StagedAttachment,
} from "./mapAssets";
import type { MapRow } from "./maps";
export type AuditRecord = {
  id: string;
  version: number;
  issues: DocumentIssue[];
};
export type RepairResult = {
  id: string;
  status: "repaired" | "unchanged" | "stale" | "unrepairable" | "not_found";
  issues: DocumentIssue[];
};
function parseDocument(text: string) {
  try {
    return validateDoc(JSON.parse(text));
  } catch {
    return {
      ok: false as const,
      issues: [
        {
          code: "INVALID_JSON",
          path: [],
          message: "Stored document is not valid JSON",
        },
      ],
    };
  }
}
export async function auditDocuments(
  env: AppEnv,
  ownerId: string,
): Promise<AuditRecord[]> {
  const rows = await all<MapRow>(
    env.DB,
    "SELECT * FROM maps WHERE owner_id=? ORDER BY id",
    ownerId,
  );
  const report: AuditRecord[] = [];
  for (const row of rows) {
    const result = parseDocument(row.doc);
    const issues: DocumentIssue[] = result.ok
      ? []
      : result.issues.map((i) => ({
          ...i,
          message: "Stored document violates validation rules",
        }));
    if (result.ok)
      for (const key of documentImageKeys(result.doc)) {
        const owned = await first<{ id: string }>(
          env.DB,
          "SELECT id FROM attachments WHERE map_id=? AND r2_key=?",
          row.id,
          key,
        );
        if (!owned)
          issues.push({
            code: "IMAGE_NOT_OWNED",
            path: ["sheets"],
            message: "Image needs ownership repair",
          });
        else if (!(await env.BUCKET.head(key)))
          issues.push({
            code: "MISSING_ASSET",
            path: ["sheets"],
            message: "Image file is unavailable",
          });
      }
    report.push({ id: row.id, version: row.version, issues });
  }
  return report;
}
export async function repairDocumentAssets(
  env: AppEnv,
  ownerId: string,
  mapId: string,
  expectedVersion: number,
): Promise<RepairResult> {
  const response = (
    status: RepairResult["status"],
    issues: DocumentIssue[] = [],
  ): RepairResult => ({ id: mapId, status, issues });
  const row = await first<MapRow>(
    env.DB,
    "SELECT * FROM maps WHERE id=? AND owner_id=? AND trashed_at IS NULL",
    mapId,
    ownerId,
  );
  if (!row) return response("not_found");
  if (row.version !== expectedVersion) return response("stale");
  const result = parseDocument(row.doc);
  if (!result.ok)
    return response(
      "unrepairable",
      result.issues.map((i) => ({
        ...i,
        message: "Stored document violates validation rules",
      })),
    );
  const doc = result.doc;
  const keys = new Map<string, string>(),
    attachments: StagedAttachment[] = [],
    stagedKeys: string[] = [];
  try {
    for (const key of documentImageKeys(doc)) {
      const a = await first<{ map_id: string; owner_id: string; mime: string }>(
        env.DB,
        "SELECT a.map_id,m.owner_id,a.mime FROM attachments a JOIN maps m ON m.id=a.map_id WHERE a.r2_key=?",
        key,
      );
      // Same generic issue for missing and foreign assets; never disclose source IDs/keys/content.
      if (!a || a.owner_id !== ownerId) {
        await cleanupStagedKeys(env.BUCKET, stagedKeys);
        return response("unrepairable", [
          {
            code: "ASSET_UNAVAILABLE",
            path: ["sheets"],
            message: "An image cannot be safely repaired",
          },
        ]);
      }
      const object = await env.BUCKET.get(key);
      if (!object) {
        await cleanupStagedKeys(env.BUCKET, stagedKeys);
        return response("unrepairable", [
          {
            code: "MISSING_ASSET",
            path: ["sheets"],
            message: "An image file is unavailable",
          },
        ]);
      }
      if (a.map_id === mapId) continue;
      const target = `maps/${mapId}/${newId("image")}`;
      stagedKeys.push(target);
      await env.BUCKET.put(target, await object.arrayBuffer(), {
        httpMetadata: object.httpMetadata,
        customMetadata: { mapId },
      });
      keys.set(key, target);
      attachments.push({
        id: newId("attachment"),
        key: target,
        mime: a.mime,
        size: object.size,
      });
    }
    if (!keys.size) return response("unchanged");
    const repaired: Doc = replaceImageKeys(doc, keys);
    const valid = validateDoc(repaired);
    if (!valid.ok) {
      await cleanupStagedKeys(env.BUCKET, stagedKeys);
      return response("unrepairable", valid.issues);
    }
    const serialized = JSON.stringify(repaired),
      version = expectedVersion + 1;
    const results = await env.DB.batch([
      ...mapRevisionStatements(
        env.DB,
        {
          ownerId,
          mapId,
          baseVersion: expectedVersion,
          doc: repaired,
          reason: "autosave",
          now: Date.now(),
        },
        row.doc,
      ),
      ...attachments.map((a) =>
        env.DB.prepare(
          "INSERT INTO attachments (id,map_id,r2_key,mime,size,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM maps WHERE id=? AND owner_id=? AND version=? AND doc=?)",
        ).bind(
          a.id,
          mapId,
          a.key,
          a.mime,
          a.size,
          Date.now(),
          mapId,
          ownerId,
          version,
          serialized,
        ),
      ),
    ]);
    if (!results[1]?.meta.changes) {
      await cleanupStagedKeys(env.BUCKET, stagedKeys);
      return response("stale");
    }
    return response("repaired");
  } catch (e) {
    await cleanupStagedKeys(env.BUCKET, stagedKeys);
    throw e;
  }
}

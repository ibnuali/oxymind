import type { Doc } from "../../shared/doc";
import type { AppEnv } from "../env";
import { all, first } from "./db";
import { ApiError } from "./http";
import { newId } from "./ids";
export type StagedAttachment = {
  id: string;
  key: string;
  mime: string;
  size: number;
};
export function documentImageKeys(doc: Doc): string[] {
  const keys = new Set<string>();
  for (const s of doc.sheets) {
    const stack = [s.root];
    while (stack.length) {
      const t = stack.pop()!;
      if (t.image) keys.add(t.image.key);
      stack.push(...t.children);
    }
  }
  return [...keys];
}
export function replaceImageKeys(doc: Doc, keys: Map<string, string>): Doc {
  const copy = structuredClone(doc);
  for (const s of copy.sheets) {
    const stack = [s.root];
    while (stack.length) {
      const t = stack.pop()!;
      if (t.image) t.image.key = keys.get(t.image.key) ?? t.image.key;
      stack.push(...t.children);
    }
  }
  return copy;
}
export async function assertMapImagesOwned(
  db: D1Database,
  mapId: string,
  doc: Doc,
): Promise<void> {
  const owned = new Set(
    (
      await all<{ r2_key: string }>(
        db,
        "SELECT r2_key FROM attachments WHERE map_id = ?",
        mapId,
      )
    ).map((a) => a.r2_key),
  );
  if (documentImageKeys(doc).some((k) => !owned.has(k)))
    throw new ApiError(
      400,
      "INVALID_DOCUMENT",
      "Some images belong to another map or are unavailable. Download JSON and ask for legacy asset repair.",
      {
        issues: [
          {
            code: "IMAGE_NOT_OWNED",
            path: ["sheets"],
            message: "Image references must belong to this map",
          },
        ],
      },
    );
}
export async function cleanupStagedKeys(
  bucket: R2Bucket,
  keys: string[],
): Promise<void> {
  if (!keys.length) return;
  try {
    await bucket.delete(keys);
  } catch {
    console.error(
      "Staged asset cleanup failed; maintenance will retry after grace period",
    );
  }
}
export function attachmentStatement(
  db: D1Database,
  mapId: string,
  a: StagedAttachment,
): D1PreparedStatement {
  return db
    .prepare(
      "INSERT INTO attachments (id,map_id,r2_key,mime,size,created_at) VALUES (?,?,?,?,?,?)",
    )
    .bind(a.id, mapId, a.key, a.mime, a.size, Date.now());
}
export async function cloneMapAssets(
  env: AppEnv,
  sourceMapId: string,
  targetMapId: string,
  doc: Doc,
): Promise<{
  doc: Doc;
  attachments: StagedAttachment[];
  stagedKeys: string[];
}> {
  const stagedKeys: string[] = [],
    attachments: StagedAttachment[] = [],
    keys = new Map<string, string>();
  try {
    for (const key of documentImageKeys(doc)) {
      const a = await first<{ mime: string; size: number }>(
        env.DB,
        "SELECT mime,size FROM attachments WHERE map_id=? AND r2_key=?",
        sourceMapId,
        key,
      );
      if (!a)
        throw new ApiError(
          400,
          "ASSET_UNAVAILABLE",
          "An image needs legacy asset repair before duplication",
        );
      const object = await env.BUCKET.get(key);
      if (!object)
        throw new ApiError(
          400,
          "ASSET_UNAVAILABLE",
          "An image file is unavailable",
        );
      const target = `maps/${targetMapId}/${newId("image")}`;
      stagedKeys.push(target); // include ambiguous failed writes in compensation
      await env.BUCKET.put(target, await object.arrayBuffer(), {
        httpMetadata: object.httpMetadata,
        customMetadata: { mapId: targetMapId },
      });
      attachments.push({
        id: newId("attachment"),
        key: target,
        mime: a.mime,
        size: object.size,
      });
      keys.set(key, target);
    }
    return { doc: replaceImageKeys(doc, keys), attachments, stagedKeys };
  } catch (e) {
    await cleanupStagedKeys(env.BUCKET, stagedKeys);
    throw e;
  }
}

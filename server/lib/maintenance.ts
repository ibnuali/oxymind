import type { AppEnv } from "../env";
import { all, first, run } from "./db";
import { deleteMapObjects } from "./storage";

const DAY = 24 * 60 * 60 * 1000;
const TRASH_RETENTION_DAYS = 30;

export async function runMaintenance(env: AppEnv): Promise<void> {
  const now = Date.now();

  await env.DB.batch([
    env.DB.prepare("DELETE FROM ai_usage WHERE day_utc < ?").bind(new Date(now-30*DAY).toISOString().slice(0,10)),
    env.DB.prepare("DELETE FROM ai_leases WHERE expires_at <= ?").bind(now),
    env.DB.prepare("DELETE FROM map_versions WHERE created_at < ?").bind(now-30*DAY),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM login_attempts WHERE created_at < ?").bind(
      now - DAY,
    ),
  ]);

  const cutoff = now - TRASH_RETENTION_DAYS * DAY;
  const trashed = await all<{ id: string }>(
    env.DB,
    `SELECT id FROM maps
     WHERE trashed_at IS NOT NULL AND trashed_at < ?
     ORDER BY trashed_at ASC
     LIMIT 50`,
    cutoff,
  );

  for (const map of trashed) {
    // The conditional delete is the lifecycle decision, serialized with restore
    // by D1. Cascades remove dependents atomically; only the winner may touch R2.
    const deleted = await run(
      env.DB,
      "DELETE FROM maps WHERE id = ? AND trashed_at < ?",
      map.id,
      cutoff,
    );
    if ((deleted.meta.changes ?? 0) === 0) continue;

    try {
      await deleteMapObjects(env.BUCKET, map.id);
    } catch (error) {
      console.error("Could not delete R2 objects for map", map.id, error);
    }
  }

  // R2 writes precede DB writes. Give uploads a day to finish, then recheck
  // references before deleting candidates missing from the initial snapshot.
  try {
    const attachmentKeys = new Set(
      (
        await all<{ r2_key: string }>(env.DB, "SELECT r2_key FROM attachments")
      ).map((row) => row.r2_key),
    );

    let cursor: string | undefined;
    let pages = 0;

    do {
      const listed = await env.BUCKET.list({ prefix: "maps/", cursor });
      const orphans: string[] = [];
      for (const object of listed.objects) {
        if (
          object.uploaded.getTime() >= now - DAY ||
          attachmentKeys.has(object.key)
        ) continue;
        const reference = await first<{ r2_key: string }>(
          env.DB,
          "SELECT r2_key FROM attachments WHERE r2_key = ?",
          object.key,
        );
        if (!reference) orphans.push(object.key);
      }

      if (orphans.length > 0) {
        await env.BUCKET.delete(orphans);
      }

      cursor = listed.truncated ? listed.cursor : undefined;
      pages += 1;
    } while (cursor && pages < 100);

    const thumbnailKeys = new Set(
      (
        await all<{ thumbnail_key: string }>(
          env.DB,
          "SELECT thumbnail_key FROM maps WHERE thumbnail_key IS NOT NULL",
        )
      ).map((row) => row.thumbnail_key),
    );

    cursor = undefined;
    pages = 0;

    do {
      const listed = await env.BUCKET.list({ prefix: "thumbs/", cursor });
      const orphans: string[] = [];
      for (const object of listed.objects) {
        if (
          object.uploaded.getTime() >= now - DAY ||
          thumbnailKeys.has(object.key)
        ) continue;
        const reference = await first<{ thumbnail_key: string }>(
          env.DB,
          "SELECT thumbnail_key FROM maps WHERE thumbnail_key = ?",
          object.key,
        );
        if (!reference) orphans.push(object.key);
      }

      if (orphans.length > 0) {
        await env.BUCKET.delete(orphans);
      }

      cursor = listed.truncated ? listed.cursor : undefined;
      pages += 1;
    } while (cursor && pages < 100);
  } catch (error) {
    console.error("Could not clean orphaned R2 objects", error);
  }
}

import { Hono } from "hono";
import type { Doc } from "../../shared/doc";
import type { AppContext } from "../env";
import { first } from "../lib/db";
import { ApiError } from "../lib/http";

const share = new Hono<AppContext>();

share.get("/:token/files/:key{.+}", async (context) => {
  const token = context.req.param("token");
  const key = context.req.param("key");

  const attachment = await first<{ mime: string }>(
    context.env.DB,
    `SELECT a.mime
     FROM attachments a
     JOIN maps m ON m.id = a.map_id
     WHERE m.share_token = ? AND m.trashed_at IS NULL AND a.r2_key = ?`,
    token,
    key,
  );

  if (!attachment) {
    throw new ApiError(404, "FILE_NOT_FOUND", "File not found");
  }

  const object = await context.env.BUCKET.get(key);
  if (!object) {
    throw new ApiError(404, "FILE_NOT_FOUND", "File not found");
  }

  return new Response(object.body, {
    headers: {
      "content-type": attachment.mime,
      "cache-control": "public, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
});

share.get("/:token", async (context) => {
  const token = context.req.param("token");

  const row = await first<{
    id: string;
    title: string;
    doc: string;
    updated_at: number;
  }>(
    context.env.DB,
    `SELECT id, title, doc, updated_at
     FROM maps
     WHERE share_token = ? AND trashed_at IS NULL`,
    token,
  );

  if (!row) {
    throw new ApiError(404, "SHARE_NOT_FOUND", "Shared map not found");
  }

  return context.json({
    map: {
      id: row.id,
      title: row.title,
      updatedAt: row.updated_at,
      doc: JSON.parse(row.doc) as Doc,
    },
  });
});

export default share;

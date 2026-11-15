import { Hono } from "hono";
import type { AppContext } from "../env";
import { first } from "../lib/db";
import { ApiError } from "../lib/http";
import { requireUser } from "../middleware/auth";

const files = new Hono<AppContext>();

files.use("*", requireUser);

files.get("/:key{.+}", async (context) => {
  const user = context.get("user");
  const key = context.req.param("key");

  const attachment = await first<{ mime: string }>(
    context.env.DB,
    `SELECT a.mime
     FROM attachments a
     JOIN maps m ON m.id = a.map_id
     WHERE a.r2_key = ? AND m.owner_id = ?`,
    key,
    user.id,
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
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
});

export default files;

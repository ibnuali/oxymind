import { Hono } from "hono";
import type { Doc } from "../../shared/doc";
import { walk } from "../../shared/tree";
import { createDocFromTemplate, type TemplateId } from "../../shared/templates";
import type { AppContext } from "../env";
import { all, first } from "../lib/db";
import { randomToken } from "../lib/crypto";
import { IMAGE_EXTENSIONS, matchesImageSignature } from "../lib/images";
import { deleteMapObjects } from "../lib/storage";
import { ApiError, parseBody } from "../lib/http";
import { newId } from "../lib/ids";
import {
  insertMapStatement,
  toApiMap,
  toApiMapSummary,
  type MapRow,
} from "../lib/maps";
import { createMapSchema, updateMapSchema } from "../lib/validate";
import { requireUser } from "../middleware/auth";

type Filter = "recent" | "all" | "starred" | "shared" | "trash";
type Sort = "recent" | "created" | "title";

const FILTERS = new Set<Filter>(["recent", "all", "starred", "shared", "trash"]);
const SORTS = new Set<Sort>(["recent", "created", "title"]);

function normalizeFilter(value: string | undefined): Filter {
  return value && FILTERS.has(value as Filter) ? (value as Filter) : "recent";
}

function normalizeSort(value: string | undefined): Sort {
  return value && SORTS.has(value as Sort) ? (value as Sort) : "recent";
}

function orderClause(filter: Filter, sort: Sort): string {
  if (filter === "trash" && sort === "recent") return "trashed_at DESC";
  switch (sort) {
    case "title":
      return "title COLLATE NOCASE ASC";
    case "created":
      return "created_at DESC";
    case "recent":
    default:
      return "COALESCE(last_opened_at, updated_at) DESC";
  }
}

const maps = new Hono<AppContext>();

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;

maps.use("*", requireUser);

maps.get("/", async (context) => {
  const user = context.get("user");
  const filter = normalizeFilter(context.req.query("filter"));
  const sort = normalizeSort(context.req.query("sort"));
  const query = (context.req.query("q") ?? "").trim().slice(0, 100);

  const conditions = ["owner_id = ?"];
  const bindings: unknown[] = [user.id];

  if (filter === "trash") {
    conditions.push("trashed_at IS NOT NULL");
  } else {
    conditions.push("trashed_at IS NULL");
  }

  if (filter === "starred") conditions.push("starred = 1");
  if (filter === "shared") conditions.push("share_token IS NOT NULL");

  if (query) {
    conditions.push("title LIKE ? COLLATE NOCASE");
    bindings.push(`%${query}%`);
  }

  const rows = await all<MapRow>(
    context.env.DB,
    `SELECT * FROM maps
     WHERE ${conditions.join(" AND ")}
     ORDER BY ${orderClause(filter, sort)}
     LIMIT 200`,
    ...bindings,
  );

  return context.json({ maps: rows.map(toApiMapSummary) });
});

maps.post("/", async (context) => {
  const user = context.get("user");
  const data = await parseBody(context, createMapSchema);
  const now = Date.now();
  const mapId = newId("map");
  const templateId: TemplateId = data.templateId ?? "blank";
  const doc = createDocFromTemplate(templateId, mapId, data.title);

  await insertMapStatement(context.env.DB, {
    id: mapId,
    ownerId: user.id,
    doc,
    now,
  }).run();

  const row = await first<MapRow>(
    context.env.DB,
    "SELECT * FROM maps WHERE id = ? AND owner_id = ?",
    mapId,
    user.id,
  );

  if (!row) {
    throw new ApiError(500, "MAP_CREATE_FAILED", "Map could not be created");
  }

  return context.json({ map: toApiMap(row) }, 201);
});

maps.get("/:id/thumbnail", async (context) => {
  const user = context.get("user");
  const id = context.req.param("id");

  const row = await first<{ thumbnail_key: string | null }>(
    context.env.DB,
    "SELECT thumbnail_key FROM maps WHERE id = ? AND owner_id = ? AND trashed_at IS NULL",
    id,
    user.id,
  );

  if (!row?.thumbnail_key) {
    throw new ApiError(404, "THUMBNAIL_NOT_FOUND", "Thumbnail not found");
  }

  const object = await context.env.BUCKET.get(row.thumbnail_key);
  if (!object) {
    throw new ApiError(404, "THUMBNAIL_NOT_FOUND", "Thumbnail not found");
  }

  return new Response(object.body, {
    headers: {
      "content-type": "image/png",
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
});

maps.post("/:id/thumbnail", async (context) => {
  const user = context.get("user");
  const id = context.req.param("id");
  const contentType = context.req.header("content-type") ?? "";

  if (!contentType.startsWith("image/png")) {
    throw new ApiError(
      400,
      "UNSUPPORTED_THUMBNAIL",
      "Thumbnail must be a PNG image",
    );
  }

  const row = await first<{ id: string }>(
    context.env.DB,
    "SELECT id FROM maps WHERE id = ? AND owner_id = ? AND trashed_at IS NULL",
    id,
    user.id,
  );

  if (!row) {
    throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  }

  const body = await context.req.arrayBuffer();
  if (body.byteLength === 0) {
    throw new ApiError(400, "EMPTY_THUMBNAIL", "Thumbnail is empty");
  }
  if (body.byteLength > MAX_THUMBNAIL_BYTES) {
    throw new ApiError(
      413,
      "THUMBNAIL_TOO_LARGE",
      "Thumbnails must be 2 MB or smaller",
    );
  }

  const key = `thumbs/${id}.png`;
  await context.env.BUCKET.put(key, body, {
    httpMetadata: { contentType: "image/png" },
    customMetadata: { mapId: id },
  });

  await context.env.DB.prepare(
    "UPDATE maps SET thumbnail_key = ? WHERE id = ? AND owner_id = ?",
  )
    .bind(key, id, user.id)
    .run();

  return context.json({ key }, 201);
});

maps.post("/:id/share", async (context) => {
  const user = context.get("user");
  const id = context.req.param("id");

  const row = await first<{ share_token: string | null }>(
    context.env.DB,
    "SELECT share_token FROM maps WHERE id = ? AND owner_id = ? AND trashed_at IS NULL",
    id,
    user.id,
  );

  if (!row) {
    throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  }

  const token = row.share_token ?? randomToken(18);

  if (!row.share_token) {
    await context.env.DB.prepare(
      "UPDATE maps SET share_token = ? WHERE id = ? AND owner_id = ?",
    )
      .bind(token, id, user.id)
      .run();
  }

  return context.json({
    token,
    url: `${new URL(context.req.url).origin}/s/${token}`,
  });
});

maps.delete("/:id/share", async (context) => {
  const user = context.get("user");
  const id = context.req.param("id");

  const result = await context.env.DB.prepare(
    "UPDATE maps SET share_token = NULL WHERE id = ? AND owner_id = ?",
  )
    .bind(id, user.id)
    .run();

  if ((result.meta.changes ?? 0) === 0) {
    throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  }

  return context.body(null, 204);
});

maps.get("/:id", async (context) => {
  const user = context.get("user");
  const id = context.req.param("id");

  const row = await first<MapRow>(
    context.env.DB,
    "SELECT * FROM maps WHERE id = ? AND owner_id = ?",
    id,
    user.id,
  );

  if (!row || row.trashed_at !== null) {
    throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  }

  const now = Date.now();
  await context.env.DB.prepare(
    "UPDATE maps SET last_opened_at = ? WHERE id = ? AND owner_id = ?",
  )
    .bind(now, id, user.id)
    .run();

  row.last_opened_at = now;
  return context.json({ map: toApiMap(row) });
});

maps.patch("/:id", async (context) => {
  const user = context.get("user");
  const id = context.req.param("id");
  const data = await parseBody(context, updateMapSchema);

  if (data.doc && data.doc.id !== id) {
    throw new ApiError(
      400,
      "INVALID_DOCUMENT",
      "Document id must match the map id",
    );
  }

  if (data.doc && JSON.stringify(data.doc).length > 900_000) {
    throw new ApiError(
      413,
      "DOCUMENT_TOO_LARGE",
      "Map documents must be under 900 KB",
    );
  }

  const row = await first<MapRow>(
    context.env.DB,
    "SELECT * FROM maps WHERE id = ? AND owner_id = ?",
    id,
    user.id,
  );

  if (!row || row.trashed_at !== null) {
    throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  }

  const now = Date.now();

  if (data.doc) {
    const expectedVersion = data.baseVersion ?? row.version;

    if (expectedVersion !== row.version) {
      return context.json(
        {
          error: {
            code: "VERSION_CONFLICT",
            message: "This map was updated in another session",
            details: { version: row.version },
          },
          version: row.version,
          doc: JSON.parse(row.doc) as Doc,
        },
        409,
      );
    }

    const title = (data.title ?? data.doc.title).slice(0, 200);
    const starred =
      data.starred === undefined ? row.starred : data.starred ? 1 : 0;
    const layout = data.doc.sheets[0]?.layout ?? row.layout;
    const nextVersion = row.version + 1;

    const result = await context.env.DB.prepare(
      `UPDATE maps
       SET title = ?, doc = ?, layout = ?, starred = ?, updated_at = ?, version = ?
       WHERE id = ? AND owner_id = ? AND version = ?`,
    )
      .bind(
        title,
        JSON.stringify(data.doc),
        layout,
        starred,
        now,
        nextVersion,
        id,
        user.id,
        row.version,
      )
      .run();

    if ((result.meta.changes ?? 0) === 0) {
      const latest = await first<{ version: number }>(
        context.env.DB,
        "SELECT version FROM maps WHERE id = ? AND owner_id = ?",
        id,
        user.id,
      );

      return context.json(
        {
          error: {
            code: "VERSION_CONFLICT",
            message: "This map was updated in another session",
            details: { version: latest?.version ?? row.version },
          },
          version: latest?.version ?? row.version,
        },
        409,
      );
    }

    return context.json({
      version: nextVersion,
      updatedAt: now,
      title,
      starred: starred === 1,
    });
  }

  if (data.title !== undefined) {
    const title = data.title.slice(0, 200);
    const starred =
      data.starred === undefined ? row.starred : data.starred ? 1 : 0;
    const doc = JSON.parse(row.doc) as Doc;
    const renamed: Doc = {
      ...doc,
      title,
      sheets: doc.sheets.map((sheet, index) => ({
        ...sheet,
        title: index === 0 ? title : sheet.title,
      })),
    };
    const nextVersion = row.version + 1;

    const result = await context.env.DB.prepare(
      `UPDATE maps
       SET title = ?, doc = ?, starred = ?, updated_at = ?, version = ?
       WHERE id = ? AND owner_id = ? AND version = ?`,
    )
      .bind(
        title,
        JSON.stringify(renamed),
        starred,
        now,
        nextVersion,
        id,
        user.id,
        row.version,
      )
      .run();

    if ((result.meta.changes ?? 0) === 0) {
      const latest = await first<{ version: number }>(
        context.env.DB,
        "SELECT version FROM maps WHERE id = ? AND owner_id = ?",
        id,
        user.id,
      );

      return context.json(
        {
          error: {
            code: "VERSION_CONFLICT",
            message: "This map was updated in another session",
            details: { version: latest?.version ?? row.version },
          },
          version: latest?.version ?? row.version,
        },
        409,
      );
    }

    return context.json({
      version: nextVersion,
      updatedAt: now,
      title,
      starred: starred === 1,
    });
  }

  const starred = data.starred ? 1 : 0;
  const result = await context.env.DB.prepare(
    `UPDATE maps SET starred = ?, updated_at = ?
     WHERE id = ? AND owner_id = ?`,
  )
    .bind(starred, now, id, user.id)
    .run();

  if ((result.meta.changes ?? 0) === 0) {
    throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  }

  return context.json({
    version: row.version,
    updatedAt: now,
    title: row.title,
    starred: starred === 1,
  });
});

maps.post("/:id/images", async (context) => {
  const user = context.get("user");
  const id = context.req.param("id");

  const row = await first<MapRow>(
    context.env.DB,
    "SELECT * FROM maps WHERE id = ? AND owner_id = ? AND trashed_at IS NULL",
    id,
    user.id,
  );

  if (!row) {
    throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  }

  const body = await context.req.parseBody();
  const candidate = Array.isArray(body.file) ? body.file[0] : body.file;

  if (!(candidate instanceof File)) {
    throw new ApiError(400, "MISSING_FILE", "An image file is required");
  }

  if (candidate.size === 0) {
    throw new ApiError(400, "EMPTY_FILE", "The image file is empty");
  }

  if (candidate.size > MAX_IMAGE_BYTES) {
    throw new ApiError(
      413,
      "IMAGE_TOO_LARGE",
      "Images must be 5 MB or smaller",
    );
  }

  const metadata = IMAGE_EXTENSIONS[candidate.type];
  if (!metadata) {
    throw new ApiError(
      400,
      "UNSUPPORTED_IMAGE",
      "Use a PNG, JPEG, WebP, or GIF image",
    );
  }

  const buffer = await candidate.arrayBuffer();
  if (!matchesImageSignature(buffer, candidate.type)) {
    throw new ApiError(
      400,
      "INVALID_IMAGE",
      "The file contents do not match the image type",
    );
  }

  const key = `maps/${id}/${newId("image")}.${metadata}`;
  await context.env.BUCKET.put(key, buffer, {
    httpMetadata: { contentType: candidate.type },
    customMetadata: { mapId: id },
  });

  await context.env.DB.prepare(
    `INSERT INTO attachments (id, map_id, r2_key, mime, size, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      newId("attachment"),
      id,
      key,
      candidate.type,
      candidate.size,
      Date.now(),
    )
    .run();

  return context.json(
    {
      image: {
        key,
        mime: candidate.type,
        size: candidate.size,
      },
    },
    201,
  );
});

maps.post("/:id/duplicate", async (context) => {
  const user = context.get("user");
  const id = context.req.param("id");

  const row = await first<MapRow>(
    context.env.DB,
    "SELECT * FROM maps WHERE id = ? AND owner_id = ? AND trashed_at IS NULL",
    id,
    user.id,
  );

  if (!row) {
    throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  }

  const now = Date.now();
  const newMapId = newId("map");
  const doc = JSON.parse(row.doc) as Doc;
  const title = `Copy of ${row.title}`.slice(0, 200);

  const duplicate: Doc = {
    ...doc,
    id: newMapId,
    title,
    sheets: doc.sheets.map((sheet, index) => ({
      ...sheet,
      title: index === 0 ? title : sheet.title,
    })),
  };

  const imageKeys = new Set<string>();
  for (const sheet of duplicate.sheets) {
    walk(sheet.root, (topic) => {
      if (topic.image) imageKeys.add(topic.image.key);
    });
  }

  const copiedKeys = new Map<string, string>();
  const attachments: D1PreparedStatement[] = [];
  try {
    for (const key of imageKeys) {
      const attachment = await first<{ mime: string; size: number }>(
        context.env.DB,
        `SELECT a.mime, a.size FROM attachments a
         JOIN maps m ON m.id = a.map_id
         WHERE a.r2_key = ? AND m.owner_id = ?`,
        key,
        user.id,
      );
      const object = attachment ? await context.env.BUCKET.get(key) : null;
      if (!attachment || !object) {
        throw new ApiError(500, "IMAGE_COPY_FAILED", "An image could not be copied");
      }
      const extension = IMAGE_EXTENSIONS[attachment.mime];
      if (!extension) {
        throw new ApiError(500, "IMAGE_COPY_FAILED", "Unsupported image type");
      }
      const newKey = `maps/${newMapId}/${newId("image")}.${extension}`;
      await context.env.BUCKET.put(newKey, object.body, {
        httpMetadata: { contentType: attachment.mime },
        customMetadata: { mapId: newMapId },
      });
      copiedKeys.set(key, newKey);
      attachments.push(
        context.env.DB.prepare(
          `INSERT INTO attachments (id, map_id, r2_key, mime, size, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(
          newId("attachment"), newMapId, newKey,
          attachment.mime, attachment.size, now,
        ),
      );
    }
    for (const sheet of duplicate.sheets) {
      walk(sheet.root, (topic) => {
        if (topic.image) topic.image.key = copiedKeys.get(topic.image.key)!;
      });
    }
    await context.env.DB.batch([
      insertMapStatement(context.env.DB, {
        id: newMapId, ownerId: user.id, doc: duplicate, now,
      }),
      ...attachments,
    ]);
  } catch (error) {
    try {
      await deleteMapObjects(context.env.BUCKET, newMapId);
    } catch (cleanupError) {
      console.error("Could not clean up failed duplicate", newMapId, cleanupError);
    }
    throw error;
  }

  const created = await first<MapRow>(
    context.env.DB,
    "SELECT * FROM maps WHERE id = ? AND owner_id = ?",
    newMapId,
    user.id,
  );

  if (!created) {
    throw new ApiError(
      500,
      "MAP_DUPLICATE_FAILED",
      "Map could not be duplicated",
    );
  }

  return context.json({ map: toApiMap(created) }, 201);
});

maps.delete("/:id", async (context) => {
  const user = context.get("user");
  const id = context.req.param("id");
  const purge = context.req.query("purge") === "1";
  const now = Date.now();

  if (purge) {
    const existing = await first<{ id: string }>(
      context.env.DB,
      "SELECT id FROM maps WHERE id = ? AND owner_id = ? AND trashed_at IS NOT NULL",
      id,
      user.id,
    );

    if (!existing) {
      throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
    }

    try {
      await deleteMapObjects(context.env.BUCKET, id);
    } catch (error) {
      console.error("Could not delete map objects", id, error);
    }
  }

  const result = purge
    ? await context.env.DB.prepare(
        "DELETE FROM maps WHERE id = ? AND owner_id = ? AND trashed_at IS NOT NULL",
      )
        .bind(id, user.id)
        .run()
    : await context.env.DB.prepare(
        `UPDATE maps SET trashed_at = ?, updated_at = ?
         WHERE id = ? AND owner_id = ? AND trashed_at IS NULL`,
      )
        .bind(now, now, id, user.id)
        .run();

  if ((result.meta.changes ?? 0) === 0) {
    throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  }

  return context.body(null, 204);
});

maps.post("/:id/restore", async (context) => {
  const user = context.get("user");
  const id = context.req.param("id");
  const now = Date.now();

  const result = await context.env.DB.prepare(
    `UPDATE maps SET trashed_at = NULL, updated_at = ?
     WHERE id = ? AND owner_id = ? AND trashed_at IS NOT NULL`,
  )
    .bind(now, id, user.id)
    .run();

  if ((result.meta.changes ?? 0) === 0) {
    throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  }

  return context.body(null, 204);
});

export default maps;

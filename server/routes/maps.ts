import { Hono } from "hono";
import type { Doc } from "../../shared/doc";
import { createDocFromTemplate, type TemplateId } from "../../shared/templates";
import type { AppContext } from "../env";
import { all, first } from "../lib/db";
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

  const row = await first<MapRow>(
    context.env.DB,
    "SELECT * FROM maps WHERE id = ? AND owner_id = ?",
    id,
    user.id,
  );

  if (!row || row.trashed_at !== null) {
    throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  }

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

  const title = (
    data.title ??
    data.doc?.title ??
    row.title
  ).slice(0, 200);
  const starred =
    data.starred === undefined ? row.starred : data.starred ? 1 : 0;
  const doc = data.doc ? JSON.stringify(data.doc) : row.doc;
  const layout =
    data.doc?.sheets[0]?.layout ?? row.layout;
  const now = Date.now();
  const nextVersion = row.version + 1;

  const result = await context.env.DB.prepare(
    `UPDATE maps
     SET title = ?, doc = ?, layout = ?, starred = ?, updated_at = ?, version = ?
     WHERE id = ? AND owner_id = ? AND version = ?`,
  )
    .bind(
      title,
      doc,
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
    return context.json(
      {
        error: {
          code: "VERSION_CONFLICT",
          message: "This map was updated in another session",
          details: { version: row.version },
        },
        version: row.version,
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

  await insertMapStatement(context.env.DB, {
    id: newMapId,
    ownerId: user.id,
    doc: duplicate,
    now,
  }).run();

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

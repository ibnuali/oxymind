import { Hono } from "hono";
import { z } from "zod";
import type { AppContext } from "../env";
import { requireUser } from "../middleware/auth";
import { ApiError, parseBody } from "./http";
import { all, first } from "./db";
import { newId } from "./ids";
import type { Tag } from "../../shared/workspace";
import type { MapRow } from "./maps";

export function normalizeOrganizationName(value: string) {
  const name = value.normalize("NFKC").trim();
  if ([...name].length < 1 || [...name].length > 60)
    throw new ApiError(
      400,
      "INVALID_NAME",
      "Use a name between 1 and 60 characters",
    );
  return { name, normalizedName: name.toLowerCase() };
}
export function organizationRoutes(kind: "folders" | "tags") {
  const routes = new Hono<AppContext>();
  const singular = kind === "folders" ? "folder" : "tag";
  routes.use("*", requireUser);
  routes.get("/", async (c) =>
    c.json({
      [kind]: await all(
        c.env.DB,
        `SELECT id,name FROM ${kind} WHERE owner_id=? ORDER BY normalized_name,id`,
        c.get("user").id,
      ),
    }),
  );
  async function write(c: import("hono").Context<AppContext>, id?: string) {
    const data = await parseBody(c, z.strictObject({ name: z.string() }));
    const { name, normalizedName } = normalizeOrganizationName(data.name);
    const owner = c.get("user").id;
    if (
      id &&
      !(await first(
        c.env.DB,
        `SELECT id FROM ${kind} WHERE id=? AND owner_id=?`,
        id,
        owner,
      ))
    )
      throw new ApiError(404, "METADATA_NOT_FOUND", "Folder or tag not found");
    const target = id ?? newId(singular);
    try {
      if (id)
        await c.env.DB.prepare(
          `UPDATE ${kind} SET name=?,normalized_name=? WHERE id=? AND owner_id=?`,
        )
          .bind(name, normalizedName, id, owner)
          .run();
      else
        await c.env.DB.prepare(
          `INSERT INTO ${kind}(id,owner_id,name,normalized_name,created_at) VALUES(?,?,?,?,?)`,
        )
          .bind(target, owner, name, normalizedName, Date.now())
          .run();
    } catch (error) {
      if (String(error).includes("UNIQUE constraint failed"))
        throw new ApiError(
          409,
          "DUPLICATE_NAME",
          "This name is already in use",
        );
      throw error;
    }
    return c.json({ [singular]: { id: target, name } }, id ? 200 : 201);
  }
  routes.post("/", (c) => write(c));
  routes.patch("/:id", (c) => write(c, c.req.param("id")));
  routes.delete("/:id", async (c) => {
    const result = await c.env.DB.prepare(
      `DELETE FROM ${kind} WHERE id=? AND owner_id=?`,
    )
      .bind(c.req.param("id"), c.get("user").id)
      .run();
    if (!result.meta.changes)
      throw new ApiError(404, "METADATA_NOT_FOUND", "Folder or tag not found");
    return c.body(null, 204);
  });
  return routes;
}
// One metadata query for the complete page, with owner checks on both sides of the junction.
export async function withMapTags<T extends MapRow>(
  db: D1Database,
  ownerId: string,
  rows: T[],
): Promise<(T & { tags: Tag[] })[]> {
  if (!rows.length) return [];
  const tags = await all<Tag & { map_id: string }>(
    db,
    `SELECT mt.map_id,t.id,t.name FROM map_tags mt JOIN tags t ON t.id=mt.tag_id JOIN maps m ON m.id=mt.map_id
   WHERE m.owner_id=? AND t.owner_id=? AND mt.map_id IN (SELECT value FROM json_each(?)) ORDER BY t.normalized_name,t.id`,
    ownerId,
    ownerId,
    JSON.stringify(rows.map((r) => r.id)),
  );
  return rows.map((row) => ({
    ...row,
    tags: tags
      .filter((t) => t.map_id === row.id)
      .map(({ id, name }) => ({ id, name })),
  }));
}

const idSchema = z.string().min(1).max(200);
const tagIdsSchema = z
  .array(idSchema)
  .min(1)
  .max(10)
  .refine((ids) => new Set(ids).size === ids.length);
export const bulkSchema = z.strictObject({
  ids: z
    .array(idSchema)
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length),
  action: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("move"), folderId: idSchema.nullable() }),
    z.strictObject({ type: z.literal("add-tags"), tagIds: tagIdsSchema }),
    z.strictObject({ type: z.literal("remove-tags"), tagIds: tagIdsSchema }),
    z.strictObject({ type: z.literal("star"), starred: z.boolean() }),
    z.strictObject({ type: z.literal("trash") }),
    z.strictObject({ type: z.literal("restore") }),
  ]),
});
export async function bulkMaps(
  db: D1Database,
  ownerId: string,
  raw: import("../../shared/workspace").BulkInput,
) {
  const parsed = bulkSchema.safeParse(raw);
  if (!parsed.success)
    throw new ApiError(
      400,
      "INVALID_BULK",
      "Select 1–50 unique maps and a valid action",
    );
  const { ids, action } = parsed.data;
  const slots = (_values: string[]) => "SELECT value FROM json_each(?)";
  const args: unknown[] = [JSON.stringify(ids), ownerId, ids.length];
  let accessible = `(SELECT count(*) FROM maps WHERE id IN (${slots(ids)}) AND owner_id=?)=?`;
  if (action.type === "move" && action.folderId !== null) {
    accessible +=
      " AND EXISTS(SELECT 1 FROM folders WHERE id=? AND owner_id=?)";
    args.push(action.folderId, ownerId);
  }
  if ("tagIds" in action) {
    accessible += ` AND (SELECT count(*) FROM tags WHERE id IN (${slots(action.tagIds)}) AND owner_id=?)=?`;
    args.push(JSON.stringify(action.tagIds), ownerId, action.tagIds.length);
  }
  const lifecycle = `NOT EXISTS(SELECT 1 FROM maps WHERE id IN (${slots(ids)}) AND ${action.type === "restore" ? "trashed_at IS NULL" : "trashed_at IS NOT NULL"})`;
  args.push(JSON.stringify(ids));
  let cap = "1";
  if (action.type === "add-tags") {
    cap = `NOT EXISTS(SELECT 1 FROM maps m WHERE m.id IN (${slots(ids)}) AND
   (SELECT count(*) FROM (SELECT tag_id FROM map_tags WHERE map_id=m.id UNION SELECT id FROM tags WHERE id IN (${slots(action.tagIds)})))>10)`;
    args.push(JSON.stringify(ids), JSON.stringify(action.tagIds));
  }
  const cte = `WITH validity AS MATERIALIZED (SELECT CASE WHEN NOT (${accessible}) THEN 404 WHEN NOT (${lifecycle}) OR NOT (${cap}) THEN 409 ELSE 200 END AS status)`;
  const guard = "(SELECT status FROM validity)=200";
  const statements = [
    db.prepare(`${cte} SELECT status FROM validity`).bind(...args),
  ];
  let mutation: string,
    values: unknown[] = [];
  if (action.type === "add-tags") {
    mutation = `INSERT INTO map_tags(map_id,tag_id) SELECT m.id,t.id FROM maps m CROSS JOIN tags t WHERE m.id IN (${slots(ids)}) AND t.id IN (${slots(action.tagIds)}) AND ${guard} AND NOT EXISTS(SELECT 1 FROM map_tags mt WHERE mt.map_id=m.id AND mt.tag_id=t.id) RETURNING map_id AS id`;
    values = [JSON.stringify(ids), JSON.stringify(action.tagIds)];
  } else if (action.type === "remove-tags") {
    mutation = `DELETE FROM map_tags WHERE map_id IN (${slots(ids)}) AND tag_id IN (${slots(action.tagIds)}) AND ${guard} RETURNING map_id AS id`;
    values = [JSON.stringify(ids), JSON.stringify(action.tagIds)];
  } else {
    const now = Date.now();
    const assignment =
      action.type === "move"
        ? "folder_id=?"
        : action.type === "star"
          ? "starred=?"
          : action.type === "trash"
            ? "trashed_at=?,updated_at=?"
            : "trashed_at=NULL,updated_at=?";
    const value =
      action.type === "move"
        ? action.folderId
        : action.type === "star"
          ? Number(action.starred)
          : now;
    const change =
      action.type === "move"
        ? " AND folder_id IS NOT ?"
        : action.type === "star"
          ? " AND starred != ?"
          : "";
    values =
      action.type === "trash"
        ? [now, now, JSON.stringify(ids)]
        : [value, JSON.stringify(ids)];
    if (change) values.push(value);
    mutation = `UPDATE maps SET ${assignment} WHERE id IN (${slots(ids)})${change} AND ${guard} RETURNING id`;
  }
  statements.push(db.prepare(`${cte} ${mutation}`).bind(...args, ...values));
  // D1 batch is a transaction. Both the status and conditional write observe the same state;
  // a SQL/constraint error rolls the entire batch back. No asynchronous validation gap.
  const results = await db.batch<{ id?: string; status?: number }>(statements);
  const status = results[0]!.results[0]!.status;
  if (status === 404)
    throw new ApiError(
      404,
      "TARGET_NOT_FOUND",
      "One or more targets are unavailable",
    );
  if (status !== 200)
    throw new ApiError(
      409,
      "BULK_CONFLICT",
      "Map lifecycle or ten-tag limit conflict",
    );
  return {
    updatedIds: [...new Set(results[1]!.results.map((row) => row.id!))].sort(),
  };
}

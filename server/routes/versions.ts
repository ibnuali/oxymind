import { withMapTags } from "../lib/workspace";
import { Hono } from "hono";
import { z } from "zod";
import type { AppContext } from "../env";
import { requireUser } from "../middleware/auth";
import { ApiError, parseBody } from "../lib/http";
import { all, first } from "../lib/db";
import { toApiMap, type MapRow } from "../lib/maps";
import { saveMapRevision } from "../lib/mapVersions";
import type { Doc } from "../../shared/doc";
const routes = new Hono<AppContext>();
routes.use("*", requireUser);
const columns =
  "id,source_version AS sourceVersion,title,created_at AS createdAt,reason";
routes.use("/:id/versions/*", async (c, next) => {
  const row = await first(
    c.env.DB,
    "SELECT id FROM maps WHERE id=? AND owner_id=? AND trashed_at IS NULL",
    c.req.param("id"),
    c.get("user").id,
  );
  if (!row) throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  await next();
});
routes.get("/:id/versions", async (c) => {
  const row = await first(
    c.env.DB,
    "SELECT id FROM maps WHERE id=? AND owner_id=? AND trashed_at IS NULL",
    c.req.param("id"),
    c.get("user").id,
  );
  if (!row) throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  const versions = await all(
    c.env.DB,
    `SELECT ${columns} FROM map_versions WHERE map_id=? AND created_at>=? ORDER BY created_at DESC,id DESC LIMIT 20`,
    c.req.param("id"),
    Date.now() - 30 * 86400000,
  );
  return c.json({ versions });
});
routes.get("/:id/versions/:versionId", async (c) => {
  const version = await first<{ doc: string }>(
    c.env.DB,
    `SELECT ${columns},doc FROM map_versions WHERE id=? AND map_id=? AND created_at>=?`,
    c.req.param("versionId"),
    c.req.param("id"),
    Date.now() - 30 * 86400000,
  );
  if (!version)
    throw new ApiError(404, "VERSION_NOT_FOUND", "Checkpoint not found");
  return c.json({ version: { ...version, doc: JSON.parse(version.doc) } });
});
routes.post("/:id/versions/:versionId/restore", async (c) => {
  const { baseVersion } = await parseBody(
    c,
    z.strictObject({ baseVersion: z.number().int().positive() }),
  );
  const version = await first<{ doc: string }>(
    c.env.DB,
    "SELECT doc FROM map_versions WHERE id=? AND map_id=? AND created_at>=?",
    c.req.param("versionId"),
    c.req.param("id"),
    Date.now() - 30 * 86400000,
  );
  if (!version)
    throw new ApiError(404, "VERSION_NOT_FOUND", "Checkpoint not found");
  const result = await saveMapRevision(c.env, {
    ownerId: c.get("user").id,
    mapId: c.req.param("id"),
    baseVersion,
    doc: JSON.parse(version.doc) as Doc,
    reason: "restore",
    now: Date.now(),
  });
  const row = await first<MapRow>(
    c.env.DB,
    "SELECT * FROM maps WHERE id=? AND owner_id=? AND trashed_at IS NULL",
    c.req.param("id"),
    c.get("user").id,
  );
  if (!row) throw new ApiError(404, "MAP_NOT_FOUND", "Map not found");
  // Return the exact revision committed by this restore, even if a later writer wins before this read.
  return c.json({
    map: toApiMap({
      ...(await withMapTags(c.env.DB, c.get("user").id, [row]))[0]!,
      doc: version.doc,
      title: result.title,
      version: result.version,
      updated_at: result.updatedAt,
      thumbnail_key: null,
    }),
  });
});
export default routes;

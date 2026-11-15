import { z } from "zod";
import type { MapListInput, MapPage } from "../../shared/workspace";
import { all } from "./db";
import { ApiError } from "./http";
import { sha256Base64Url } from "./crypto";
import { toApiMapSummary, type MapRow } from "./maps";
import { withMapTags } from "./workspace";
const inputSchema = z.strictObject({
  filter: z.enum(["recent", "all", "starred", "shared", "trash"]),
  sort: z.enum(["recent", "created", "title"]),
  q: z.string().optional(),
  folderId: z.string().min(1).max(200).optional(),
  tagIds: z.array(z.string().min(1).max(200)).max(10).optional(),
  cursor: z.string().min(1).max(4096).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});
const cursorSchema = z.strictObject({
  v: z.literal(1),
  fingerprint: z.string(),
  value: z.union([z.string(), z.number().int().nonnegative()]),
  id: z.string().min(1).max(200),
});
function badCursor(): never {
  throw new ApiError(400, "INVALID_CURSOR", "Invalid cursor or query mismatch");
}
function encode(value: unknown) {
  return btoa(
    String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))),
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
function decode(value: string) {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) return badCursor();
    const bytes = Uint8Array.from(
      atob(value.replaceAll("-", "+").replaceAll("_", "/")),
      (c) => c.charCodeAt(0),
    );
    const result = cursorSchema.parse(
      JSON.parse(
        new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(
          bytes,
        ),
      ),
    );
    if (encode(result) !== value) return badCursor();
    return result;
  } catch {
    return badCursor();
  }
}
// No document JSON is read on this path. The sort expression is selected only from constants.
export async function listMaps(
  db: D1Database,
  ownerId: string,
  raw: MapListInput,
): Promise<MapPage> {
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success)
    throw new ApiError(400, "INVALID_QUERY", "Invalid map list query");
  const input = parsed.data,
    limit = input.limit ?? 50;
  const q = (input.q ?? "")
    .trim()
    .slice(0, 100)
    .replace(/[A-Z]/g, (c) => c.toLowerCase());
  const tags = [...new Set(input.tagIds ?? [])].sort();
  const fingerprint = await sha256Base64Url(
    JSON.stringify([
      ownerId,
      input.filter,
      input.sort,
      q,
      input.folderId ?? null,
      tags,
      limit,
    ]),
  );
  const column =
    input.sort === "title"
      ? "m.title COLLATE NOCASE"
      : input.sort === "created"
        ? "m.created_at"
        : input.filter === "trash"
          ? "m.trashed_at"
          : "COALESCE(m.last_opened_at,m.updated_at)";
  const ascending = input.sort === "title";
  const conditions = [
    "m.owner_id=?",
    input.filter === "trash"
      ? "m.trashed_at IS NOT NULL"
      : "m.trashed_at IS NULL",
  ];
  const args: unknown[] = [ownerId];
  if (input.filter === "starred") conditions.push("m.starred=1");
  if (input.filter === "shared") conditions.push("m.share_token IS NOT NULL");
  if (q) {
    conditions.push("m.title LIKE ? ESCAPE '\\' COLLATE NOCASE");
    args.push("%" + q.replace(/[\\%_]/g, (c) => "\\" + c) + "%");
  }
  if (input.folderId === "unfiled") conditions.push("m.folder_id IS NULL");
  else if (input.folderId) {
    conditions.push(
      "m.folder_id=? AND EXISTS(SELECT 1 FROM folders f WHERE f.id=m.folder_id AND f.owner_id=m.owner_id)",
    );
    args.push(input.folderId);
  }
  for (const tag of tags) {
    conditions.push(
      "EXISTS(SELECT 1 FROM map_tags mt JOIN tags t ON t.id=mt.tag_id WHERE mt.map_id=m.id AND t.owner_id=m.owner_id AND t.id=?)",
    );
    args.push(tag);
  }
  if (input.cursor) {
    const cursor = decode(input.cursor);
    if (
      cursor.fingerprint !== fingerprint ||
      typeof cursor.value !== (ascending ? "string" : "number")
    )
      badCursor();
    const cmp = ascending ? ">" : "<";
    conditions.push(
      `(${column} ${cmp} ? OR (${column} = ? AND m.id ${cmp} ?))`,
    );
    args.push(cursor.value, cursor.value, cursor.id);
  }
  const rows = await all<MapRow & { sort_value: string | number }>(
    db,
    `SELECT m.id,m.owner_id,m.title,m.starred,m.trashed_at,m.version,m.created_at,m.updated_at,m.last_opened_at,m.thumbnail_key,
  (SELECT f.id FROM folders f WHERE f.id=m.folder_id AND f.owner_id=m.owner_id) AS folder_id,${column} AS sort_value
  FROM maps m WHERE ${conditions.join(" AND ")} ORDER BY ${column} ${ascending ? "ASC" : "DESC"},m.id ${ascending ? "ASC" : "DESC"} LIMIT ?`,
    ...args,
    limit + 1,
  );
  const visible = rows.slice(0, limit),
    last = visible.at(-1);
  return {
    maps: (await withMapTags(db, ownerId, visible)).map(toApiMapSummary),
    nextCursor:
      rows.length > limit && last
        ? encode({ v: 1, fingerprint, value: last.sort_value, id: last.id })
        : null,
  };
}

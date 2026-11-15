import type { Doc } from "../../shared/doc";

export interface MapRow {
  id: string;
  owner_id: string;
  title: string;
  doc: string;
  layout: string;
  thumbnail_key: string | null;
  starred: number;
  trashed_at: number | null;
  share_token: string | null;
  version: number;
  created_at: number;
  updated_at: number;
  last_opened_at: number | null;
}

export interface ApiMapSummary {
  id: string;
  title: string;
  starred: boolean;
  trashedAt: number | null;
  version: number;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number | null;
  thumbnailUrl: string | null;
}

export interface ApiMap extends ApiMapSummary {
  doc: Doc;
  shareToken: string | null;
}

export interface CreateMapStatementArgs {
  id: string;
  ownerId: string;
  doc: Doc;
  now: number;
}

export function insertMapStatement(
  db: D1Database,
  { id, ownerId, doc, now }: CreateMapStatementArgs,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO maps (
        id, owner_id, title, doc, layout, thumbnail_key, starred, trashed_at,
        share_token, version, created_at, updated_at, last_opened_at
      ) VALUES (?, ?, ?, ?, ?, NULL, 0, NULL, NULL, 1, ?, ?, ?)`,
    )
    .bind(
      id,
      ownerId,
      doc.title,
      JSON.stringify(doc),
      doc.sheets[0]?.layout ?? "unbalanced",
      now,
      now,
      now,
    );
}

export function toApiMapSummary(row: MapRow): ApiMapSummary {
  return {
    id: row.id,
    title: row.title,
    starred: row.starred === 1,
    trashedAt: row.trashed_at,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastOpenedAt: row.last_opened_at,
    thumbnailUrl: row.thumbnail_key
      ? `/api/maps/${row.id}/thumbnail?v=${row.updated_at}`
      : null,
  };
}

export function toApiMap(row: MapRow): ApiMap {
  return {
    ...toApiMapSummary(row),
    doc: JSON.parse(row.doc) as Doc,
    shareToken: row.share_token,
  };
}

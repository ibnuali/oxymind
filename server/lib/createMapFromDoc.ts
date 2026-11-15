import type { Doc } from "../../shared/doc";
import {
  remapDocIds,
  stripImportedImages,
  type ImportWarning,
} from "../../shared/import";
import { validateDoc } from "../../shared/validation";
import type { AppEnv } from "../env";
import { first } from "./db";
import { ApiError } from "./http";
import { newId } from "./ids";
import { insertMapStatement, toApiMap, type ApiMap, type MapRow } from "./maps";
export function requireValidDoc(input: unknown): Doc {
  const result = validateDoc(input);
  if (!result.ok)
    throw new ApiError(
      result.issues.some((i) => i.code === "DOCUMENT_TOO_LARGE") ? 413 : 400,
      "INVALID_DOCUMENT",
      "This map needs repair. Download JSON to preserve your work.",
      { issues: result.issues },
    );
  return result.doc;
}
export async function createMapFromDoc(
  env: AppEnv,
  ownerId: string,
  input: Doc,
): Promise<{ map: ApiMap; warnings: ImportWarning[] }> {
  const validated = requireValidDoc(input);
  const stripped = stripImportedImages(validated);
  const id = newId("map");
  const doc = requireValidDoc(remapDocIds(stripped.doc, id, newId));
  await insertMapStatement(env.DB, { id, ownerId, doc, now: Date.now() }).run();
  const row = await first<MapRow>(
    env.DB,
    "SELECT * FROM maps WHERE id=? AND owner_id=?",
    id,
    ownerId,
  );
  if (!row)
    throw new ApiError(500, "MAP_CREATE_FAILED", "Map could not be created");
  return {
    map: toApiMap(row),
    warnings: stripped.removedCount
      ? [
          {
            code: "IMAGES_REMOVED",
            message: `${stripped.removedCount} image reference(s) removed. JSON contains keys, not image files.`,
          },
        ]
      : [],
  };
}

import type { MapPage, MapSort } from "@shared/workspace";
export class WorkspaceSelection {
  readonly selected = new Set<string>();
  private identity = "";
  toggle(id: string) {
    if (this.selected.has(id)) this.selected.delete(id);
    else if (this.selected.size < 50) this.selected.add(id);
  }
  clear() {
    this.selected.clear();
  }
  selectLoaded(ids: string[]) {
    this.clear();
    ids.slice(0, 50).forEach((id) => this.selected.add(id));
  }
  resetFor(identity: string) {
    if (this.identity !== identity) {
      this.clear();
      this.identity = identity;
    }
  }
}
export function flattenMapPages(pages: MapPage[] = []) {
  const seen = new Set<string>();
  return pages
    .flatMap((p) => p.maps)
    .filter((m) => {
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
}
export function readWorkspaceParams(params: URLSearchParams) {
  const value = params.get("sort");
  return {
    folderId: params.get("folderId") || undefined,
    tagIds: [...new Set(params.getAll("tagId"))].filter(Boolean).sort(),
    q: params.get("q") ?? "",
    sort: (value === "created" || value === "title"
      ? value
      : "recent") as MapSort,
  };
}
export function writeWorkspaceParams(
  params: URLSearchParams,
  input: ReturnType<typeof readWorkspaceParams>,
) {
  const next = new URLSearchParams(params);
  for (const key of ["folderId", "tagId", "q", "sort", "cursor"])
    next.delete(key);
  if (input.folderId) next.set("folderId", input.folderId);
  for (const id of [...new Set(input.tagIds)].sort()) next.append("tagId", id);
  if (input.q) next.set("q", input.q);
  if (input.sort !== "recent") next.set("sort", input.sort);
  return next;
}
export async function confirmMetadataDelete(
  kind: "folder" | "tag",
  confirm: (message: string) => boolean,
  remove: () => Promise<unknown>,
) {
  if (!confirm(`Delete this ${kind}? Maps will be preserved.`)) return false;
  await remove();
  return true;
}

export interface Folder {
  id: string;
  name: string;
}
export interface Tag {
  id: string;
  name: string;
}
export type MapFilter = "recent" | "all" | "starred" | "shared" | "trash";
export type MapSort = "recent" | "created" | "title";
export interface MapSummary {
  id: string;
  title: string;
  starred: boolean;
  trashedAt: number | null;
  version: number;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number | null;
  thumbnailUrl: string | null;
  folderId: string | null;
  tags: Tag[];
}
export interface MapListInput {
  filter: MapFilter;
  q?: string;
  sort: MapSort;
  folderId?: string;
  tagIds?: string[];
  cursor?: string;
  limit?: number;
}
export interface MapPage {
  maps: MapSummary[];
  nextCursor: string | null;
}
export type BulkAction =
  | { type: "move"; folderId: string | null }
  | { type: "add-tags" | "remove-tags"; tagIds: string[] }
  | { type: "star"; starred: boolean }
  | { type: "trash" | "restore" };
export interface BulkInput {
  ids: string[];
  action: BulkAction;
}

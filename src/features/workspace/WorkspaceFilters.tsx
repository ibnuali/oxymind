import type { Folder, Tag, MapSort } from "@shared/workspace";
export interface WorkspaceFilterValue {
  q: string;
  sort: MapSort;
  folderId: string | undefined;
  tagIds: string[];
  layout: "grid" | "list";
}
export function WorkspaceFilters({
  value,
  folders,
  tags,
  onChange,
}: {
  value: WorkspaceFilterValue;
  folders: Folder[];
  tags: Tag[];
  onChange: (value: WorkspaceFilterValue) => void;
}) {
  const patch = (next: Partial<WorkspaceFilterValue>) =>
    onChange({ ...value, ...next });
  return (
    <div className="flex min-w-0 flex-wrap gap-3">
      <label className="w-full">
        Search maps
        <input
          type="search"
          aria-label="Search maps"
          value={value.q}
          onChange={(e) => patch({ q: e.target.value })}
          className="block w-full rounded border p-2"
        />
      </label>
      <label>
        Sort
        <select
          aria-label="Sort maps"
          value={value.sort}
          onChange={(e) => patch({ sort: e.target.value as MapSort })}
          className="block max-w-full rounded p-2"
        >
          <option value="recent">Last opened</option>
          <option value="title">Title A–Z</option>
          <option value="created">Date created</option>
        </select>
      </label>
      <label>
        View
        <select
          aria-label="View maps"
          value={value.layout}
          onChange={(e) => patch({ layout: e.target.value as "grid" | "list" })}
          className="block rounded p-2"
        >
          <option value="grid">Grid</option>
          <option value="list">List</option>
        </select>
      </label>
      <label className="min-w-0">
        Folder
        <select
          aria-label="Filter folder"
          value={value.folderId ?? ""}
          onChange={(e) => patch({ folderId: e.target.value || undefined })}
          className="block max-w-full rounded p-2"
        >
          <option value="">All folders</option>
          <option value="unfiled">Unfiled</option>
          {value.folderId &&
            value.folderId !== "unfiled" &&
            !folders.some((f) => f.id === value.folderId) && (
              <option value={value.folderId}>Unavailable folder</option>
            )}
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="flex min-w-0 flex-wrap gap-2">
        <legend>Tags (match all)</legend>
        {tags.map((t) => (
          <label
            key={t.id}
            className="flex max-w-full items-center gap-2 break-all"
          >
            <input
              type="checkbox"
              checked={value.tagIds.includes(t.id)}
              disabled={
                !value.tagIds.includes(t.id) && value.tagIds.length >= 10
              }
              onChange={(e) =>
                patch({
                  tagIds: e.target.checked
                    ? [...value.tagIds, t.id]
                    : value.tagIds.filter((id) => id !== t.id),
                })
              }
            />
            {t.name}
          </label>
        ))}
      </fieldset>
    </div>
  );
}

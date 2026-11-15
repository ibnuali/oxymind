import { useResponsiveLayout } from "@/lib/useResponsiveLayout";
import { Modal } from "@/components/ui/modal";
import { useState } from "react";
import type { BulkAction, Folder, Tag } from "@shared/workspace";
import { Button } from "@/components/ui/button";
export function BulkActionBar({
  count,
  trash,
  pending,
  folders,
  tags,
  onAction,
  onClear,
}: {
  count: number;
  trash: boolean;
  pending: boolean;
  folders: Folder[];
  tags: Tag[];
  onAction: (action: BulkAction) => void;
  onClear: () => void;
}) {
  const { compact } = useResponsiveLayout();
  const [open, setOpen] = useState(false);
  const [folderId, setFolderId] = useState(""),
    [tagId, setTagId] = useState("");
  const validFolder = folders.some((f) => f.id === folderId) ? folderId : "";
  const validTag = tags.some((t) => t.id === tagId) ? tagId : "";
  const actions = (
    <section
      aria-label="Selected map actions"
      className="my-3 rounded-xl border border-dash-border bg-dash-panel p-3"
    >
      <p className="mb-2 text-sm" role="status">
        {count} selected (maximum 50)
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={onClear}
        >
          Clear selection
        </Button>
        {trash ? (
          <Button
            size="sm"
            disabled={pending}
            onClick={() => onAction({ type: "restore" })}
          >
            Restore
          </Button>
        ) : (
          <>
            <label>
              Move to{" "}
              <select
                aria-label="Destination folder"
                value={validFolder}
                onChange={(e) => setFolderId(e.target.value)}
                className="max-w-48 rounded bg-dash-card p-2"
              >
                <option value="">Unfiled</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() =>
                onAction({ type: "move", folderId: validFolder || null })
              }
            >
              Move
            </Button>
            <label>
              Tag{" "}
              <select
                aria-label="Action tag"
                value={validTag}
                onChange={(e) => setTagId(e.target.value)}
                className="max-w-48 rounded bg-dash-card p-2"
              >
                <option value="">Choose a tag</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <Button
              size="sm"
              variant="outline"
              disabled={pending || !validTag}
              onClick={() => onAction({ type: "add-tags", tagIds: [validTag] })}
            >
              Add tag
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pending || !validTag}
              onClick={() =>
                onAction({ type: "remove-tags", tagIds: [validTag] })
              }
            >
              Remove tag
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => onAction({ type: "star", starred: true })}
            >
              Star
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => onAction({ type: "star", starred: false })}
            >
              Unstar
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => onAction({ type: "trash" })}
            >
              Move to trash
            </Button>
          </>
        )}
      </div>
    </section>
  );
  return compact ? (
    <div className="my-3 flex flex-wrap items-center gap-2">
      <span>{count} selected</span>
      <Button disabled={pending} onClick={onClear}>
        Clear selection
      </Button>
      <Button onClick={() => setOpen(true)}>Actions</Button>
      <Modal
        open={open}
        title="Selected map actions"
        onClose={() => setOpen(false)}
      >
        {actions}
      </Modal>
    </div>
  ) : (
    actions
  );
}

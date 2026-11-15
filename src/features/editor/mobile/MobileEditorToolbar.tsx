import { Button } from "@/components/ui/button";
export function MobileEditorToolbar({
  selectedIds,
  isRoot,
  onAddChild,
  onAddSibling,
  onEdit,
  onMore,
}: {
  selectedIds: string[];
  isRoot: boolean;
  onAddChild: () => void;
  onAddSibling: () => void;
  onEdit: () => void;
  onMore: () => void;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Topic actions"
      className="safe-bottom flex shrink-0 flex-wrap justify-center gap-1 border-t bg-white p-1 text-chrome-text"
    >
      {selectedIds.length === 1 ? (
        <>
          <Button variant="ghost" onClick={onAddChild}>
            Add child
          </Button>
          <Button variant="ghost" onClick={onEdit}>
            Edit
          </Button>
          <Button variant="ghost" disabled={isRoot} onClick={onAddSibling}>
            Add sibling
          </Button>
          <Button variant="ghost" onClick={onMore}>
            More
          </Button>
        </>
      ) : (
        <>
          <span className="p-2">
            {selectedIds.length
              ? `${selectedIds.length} topics selected`
              : "Select a topic to edit"}
          </span>
          {selectedIds.length > 1 && <Button onClick={onMore}>More</Button>}
        </>
      )}
    </div>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useResponsiveLayout } from "@/lib/useResponsiveLayout";
import type { ExportFormat } from "../export/exporters";
export type EditorPanel = "ai" | "markers" | "style" | "note" | "outliner";
export type HeaderSaveState =
  "idle" | "saving" | "retrying" | "saved" | "error" | "conflict";
export function EditorHeader({
  title,
  starred,
  onToggleStar,
  saveState = "idle",
  onOpenPanel,
  activePanel,
  onInsertImage,
  imageUploading = false,
  onRelationship,
  relationshipMode = false,
  onSummary,
  onBoundary,
  onShare,
  onExport,
  onShortcuts,
  onHistory,
  onRename,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  editing = false,
}: {
  title: string;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  editing?: boolean;
  onHistory?: () => void;
  onRename?: () => void;
  starred?: boolean;
  onToggleStar?: () => void;
  saveState?: HeaderSaveState;
  onOpenPanel?: (panel: EditorPanel) => void;
  activePanel?: EditorPanel | null;
  onInsertImage?: () => void;
  imageUploading?: boolean;
  onRelationship?: () => void;
  relationshipMode?: boolean;
  onSummary?: () => void;
  onBoundary?: () => void;
  onShare?: () => void;
  onExport?: (format: ExportFormat) => void;
  onShortcuts?: () => void;
}) {
  const { compact } = useResponsiveLayout();
  const [open, setOpen] = useState(false);
  const run = (action?: () => void) => () => {
    setOpen(false);
    action?.();
  };
  return (
    <header className="flex min-h-[52px] shrink-0 items-center gap-1 border-b border-chrome-border bg-chrome-bg px-1 text-chrome-text">
      <Link
        to="/"
        aria-label="Back to files"
        className="inline-flex min-h-11 min-w-11 items-center justify-center"
        onClick={(e) => {
          if (editing) e.preventDefault();
        }}
      >
        ←
      </Link>
      <button
        type="button"
        aria-label="Rename map"
        title={title}
        onClick={onRename}
        disabled={editing}
        className="min-w-0 flex-1 truncate text-left text-sm"
      >
        {title || "Untitled"}
      </button>
      {!compact && (
        <>
          <Button variant="ghost" onClick={onToggleStar}>
            {starred ? "Unstar" : "Star"}
          </Button>
          <span role="status">{saveState === "idle" ? "" : saveState}</span>
        </>
      )}
      <Button
        variant="ghost"
        aria-label="Undo"
        onClick={onUndo}
        disabled={!canUndo || editing}
      >
        ↶
      </Button>
      <Button
        variant="ghost"
        aria-label="Redo"
        onClick={onRedo}
        disabled={!canRedo || editing}
      >
        ↷
      </Button>
      <Button
        variant="ghost"
        aria-label="More editor actions"
        onClick={() => setOpen(true)}
        disabled={editing}
      >
        More
      </Button>
      <Modal open={open} title="Editor actions" onClose={() => setOpen(false)}>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={run(onShare)}>Share</Button>
          <Button onClick={run(onHistory)}>History</Button>
          {(["ai", "markers", "style", "note", "outliner"] as const).map(
            (p) => (
              <Button key={p} onClick={run(() => onOpenPanel?.(p))}>
                {p === "ai"
                  ? "AI"
                  : p === "markers"
                    ? "Marker"
                    : p.charAt(0).toUpperCase() + p.slice(1)}
              </Button>
            ),
          )}
          <Button onClick={run(onInsertImage)} disabled={imageUploading}>
            {imageUploading ? "Uploading image…" : "Image"}
          </Button>
          <Button onClick={run(onRelationship)} aria-pressed={relationshipMode}>
            Relationship
          </Button>
          <Button onClick={run(onSummary)}>Summary</Button>
          <Button onClick={run(onBoundary)}>Boundary</Button>
          {(["png", "svg", "markdown", "json", "print"] as const).map((f) => (
            <Button key={f} onClick={run(() => onExport?.(f))}>
              Export {f.toUpperCase()}
            </Button>
          ))}
          <Button onClick={run(onShortcuts)}>Shortcuts</Button>
        </div>
      </Modal>
    </header>
  );
}

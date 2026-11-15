import { useState, type ReactNode } from "react";
import {
  AlignLeft,
  ChevronDown,
  Download,
  Ellipsis,
  Frame,
  Highlighter,
  Image,
  Keyboard,
  ListChecks,
  Menu,
  MessageSquare,
  Palette,
  PanelRight,
  Play,
  Plus,
  Search,
  Share2,
  Sparkles,
  StickyNote,
  Star,
  Workflow,
  Wrench,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useClickOutside } from "@/lib/useClickOutside";
import { cn } from "@/lib/utils";
import type { ExportFormat } from "../export/exporters";

export type EditorPanel = "ai" | "markers" | "style" | "note" | "outliner";

const EXPORT_OPTIONS: { format: ExportFormat; label: string }[] = [
  { format: "png", label: "PNG image" },
  { format: "svg", label: "SVG vector" },
  { format: "markdown", label: "Markdown" },
  { format: "json", label: "JSON document" },
  { format: "print", label: "Print…" },
];

function ToolbarButton({
  label,
  children,
  onClick,
  active,
  disabled,
}: {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-md text-chrome-muted transition-colors outline-none hover:bg-chrome-hover hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-brand/40 disabled:pointer-events-none disabled:opacity-40",
        active && "bg-brand/10 text-brand",
      )}
    >
      {children}
    </button>
  );
}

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
}: {
  title: string;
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
  const [localStarred, setLocalStarred] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const exportRef = useClickOutside<HTMLDivElement>(
    () => setExportOpen(false),
    exportOpen,
  );
  const toolsRef = useClickOutside<HTMLDivElement>(
    () => setToolsOpen(false),
    toolsOpen,
  );
  const isStarred = starred ?? localStarred;

  const toggleStar = () => {
    if (onToggleStar) onToggleStar();
    else setLocalStarred((value) => !value);
  };

  const mobileTools: {
    label: string;
    run: () => void;
    disabled?: boolean;
    dividerBefore?: boolean;
  }[] = [
    { label: "Expand with AI", run: () => onOpenPanel?.("ai") },
    { label: "Marker", run: () => onOpenPanel?.("markers") },
    { label: "Style", run: () => onOpenPanel?.("style") },
    { label: "Note", run: () => onOpenPanel?.("note") },
    { label: "Outliner", run: () => onOpenPanel?.("outliner") },
    {
      label: "Relationship",
      run: () => onRelationship?.(),
      disabled: !onRelationship,
    },
    {
      label: "Boundary",
      run: () => onBoundary?.(),
      disabled: !onBoundary,
    },
    { label: "Summary", run: () => onSummary?.(), disabled: !onSummary },
    {
      label: imageUploading ? "Uploading image…" : "Image",
      run: () => onInsertImage?.(),
      disabled: !onInsertImage || imageUploading,
      dividerBefore: true,
    },
    {
      label: "Export PNG",
      run: () => onExport?.("png"),
      disabled: !onExport,
    },
    {
      label: "Shortcuts",
      run: () => onShortcuts?.(),
      dividerBefore: true,
    },
  ];

  return (
    <header className="grid h-[52px] shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b border-chrome-border bg-chrome-bg px-2.5">
      <div className="flex min-w-0 items-center gap-1">
        <span className="hidden h-7 items-center gap-1.5 rounded-full border border-chrome-border bg-white px-2.5 text-[12px] font-medium text-chrome-text shadow-sm sm:inline-flex">
          <Sparkles className="size-3.5 text-brand" />
          Oxymind Agent
        </span>

        <Link
          to="/"
          aria-label="Back to files"
          title="Back to files"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-chrome-muted transition-colors outline-none hover:bg-chrome-hover hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <Menu className="size-4" />
        </Link>

        <div className="ml-1 flex min-w-0 items-center">
          <button
            type="button"
            aria-label="Rename map"
            onClick={onRename}
            className="truncate text-[13px] font-medium text-chrome-text"
          >
            {title || "Untitled"}
          </button>
          <IconButton
            label={isStarred ? "Unstar map" : "Star map"}
            aria-pressed={isStarred}
            onClick={toggleStar}
            className={cn(isStarred && "text-amber-500")}
          >
            <Star className={cn("size-4", isStarred && "fill-current")} />
          </IconButton>
          {saveState !== "idle" ? (
            <span
              role="status"
              aria-live="polite"
              className={cn(
                "ml-1 shrink-0 text-[11px]",
                saveState === "error"
                  ? "text-red-500"
                  : saveState === "conflict"
                    ? "text-amber-600"
                    : "text-chrome-muted",
              )}
            >
              {saveState === "saving" || saveState === "retrying"
                ? "Saving…"
                : saveState === "saved"
                  ? "Saved"
                  : saveState === "error"
                    ? "Save failed"
                    : "Conflict"}
            </span>
          ) : null}
        </div>
      </div>

      <div className="hidden items-center gap-0.5 xl:flex">
        <ToolbarButton
          label="Relationship"
          active={relationshipMode}
          onClick={onRelationship}
        >
          <Workflow className="size-4" />
        </ToolbarButton>
        <ToolbarButton label="Boundary" onClick={onBoundary}>
          <Frame className="size-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Marker"
          active={activePanel === "markers"}
          onClick={() => onOpenPanel?.("markers")}
        >
          <Highlighter className="size-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Style"
          active={activePanel === "style"}
          onClick={() => onOpenPanel?.("style")}
        >
          <Palette className="size-4" />
        </ToolbarButton>
        <ToolbarButton label="Summary" onClick={onSummary}>
          <AlignLeft className="size-4" />
        </ToolbarButton>
        <span className="mx-1 h-4 w-px bg-chrome-border" />
        <ToolbarButton
          label="Note"
          active={activePanel === "note"}
          onClick={() => onOpenPanel?.("note")}
        >
          <StickyNote className="size-4" />
        </ToolbarButton>
        <ToolbarButton
          label={imageUploading ? "Uploading image" : "Image"}
          disabled={imageUploading || !onInsertImage}
          onClick={onInsertImage}
        >
          <Image className="size-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Task marker"
          onClick={() => onOpenPanel?.("markers")}
        >
          <ListChecks className="size-4" />
        </ToolbarButton>
        <ToolbarButton label="Insert" disabled>
          <Plus className="size-4" />
        </ToolbarButton>
        <span className="inline-flex items-center text-chrome-muted/50">
          <ChevronDown className="size-3" />
        </span>
      </div>

      <div className="flex items-center justify-end gap-0.5">
        <Button size="sm" onClick={() => onOpenPanel?.("ai")} aria-pressed={activePanel === "ai"}>AI</Button>
        <Button size="sm" onClick={onHistory}>
          History
        </Button>
        <div ref={toolsRef} className="relative xl:hidden">
          <IconButton
            label="Tools"
            aria-expanded={toolsOpen}
            onClick={() => setToolsOpen((value) => !value)}
          >
            <Wrench className="size-4" />
          </IconButton>
          {toolsOpen ? (
            <div className="absolute right-0 top-full z-40 mt-1 max-h-[70vh] w-48 overflow-y-auto rounded-xl border border-chrome-border bg-white p-1.5 shadow-[0_18px_45px_rgba(16,16,20,0.18)]">
              {mobileTools.map((tool) => (
                <div key={tool.label}>
                  {tool.dividerBefore ? (
                    <div className="my-1 h-px bg-chrome-border" />
                  ) : null}
                  <button
                    type="button"
                    disabled={tool.disabled}
                    onClick={() => {
                      setToolsOpen(false);
                      tool.run();
                    }}
                    className="flex h-8 w-full items-center rounded-md px-2 text-left text-[12px] text-chrome-text hover:bg-chrome-hover disabled:opacity-40"
                  >
                    {tool.label}
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <span className="mr-1 flex size-7 items-center justify-center rounded-full bg-gradient-to-br from-brand to-brand-strong text-[10px] font-semibold text-white">
          OX
        </span>
        <Button
          size="sm"
          disabled={!onShare}
          onClick={onShare}
          title="Share map"
        >
          <Share2 className="size-3.5" />
          Share
        </Button>

        <span className="mx-1 hidden h-4 w-px bg-chrome-border md:block" />

        <div className="hidden items-center md:flex">
          <IconButton label="Present" disabled>
            <Play className="size-4" />
          </IconButton>
          <IconButton
            label="Keyboard shortcuts"
            onClick={onShortcuts}
            disabled={!onShortcuts}
          >
            <Keyboard className="size-4" />
          </IconButton>
          <div ref={exportRef} className="relative">
            <IconButton
              label="Export"
              aria-expanded={exportOpen}
              disabled={!onExport}
              onClick={() => setExportOpen((value) => !value)}
            >
              <Download className="size-4" />
            </IconButton>
            {exportOpen ? (
              <div className="absolute right-0 top-full z-40 mt-1 w-44 rounded-xl border border-chrome-border bg-white p-1.5 shadow-[0_18px_45px_rgba(16,16,20,0.18)]">
                {EXPORT_OPTIONS.map((option) => (
                  <button
                    key={option.format}
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      onExport?.(option.format);
                    }}
                    className="flex h-8 w-full items-center rounded-md px-2 text-left text-[12px] text-chrome-text transition-colors hover:bg-chrome-hover"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <IconButton label="Search in map" disabled>
            <Search className="size-4" />
          </IconButton>
          <IconButton label="Comments" disabled>
            <MessageSquare className="size-4" />
          </IconButton>
          <IconButton label="Toggle sidebar" disabled>
            <PanelRight className="size-4" />
          </IconButton>
          <IconButton label="More options" disabled>
            <Ellipsis className="size-4" />
          </IconButton>
        </div>
      </div>
    </header>
  );
}

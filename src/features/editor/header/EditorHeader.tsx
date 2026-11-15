import { useState, type ReactNode } from "react";
import {
  AlignLeft,
  ChevronDown,
  Download,
  Ellipsis,
  Frame,
  Highlighter,
  Image,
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
} from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

export type EditorPanel = "markers" | "style" | "note" | "outliner";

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
  | "idle"
  | "saving"
  | "saved"
  | "error"
  | "conflict";

export function EditorHeader({
  title,
  starred,
  onToggleStar,
  saveState = "idle",
  onOpenPanel,
  activePanel,
  onInsertImage,
  imageUploading = false,
}: {
  title: string;
  starred?: boolean;
  onToggleStar?: () => void;
  saveState?: HeaderSaveState;
  onOpenPanel?: (panel: EditorPanel) => void;
  activePanel?: EditorPanel | null;
  onInsertImage?: () => void;
  imageUploading?: boolean;
}) {
  const [localStarred, setLocalStarred] = useState(false);
  const isStarred = starred ?? localStarred;

  const toggleStar = () => {
    if (onToggleStar) onToggleStar();
    else setLocalStarred((value) => !value);
  };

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
          <span className="truncate text-[13px] font-medium text-chrome-text">
            {title}
          </span>
          <IconButton
            label={isStarred ? "Unstar map" : "Star map"}
            aria-pressed={isStarred}
            onClick={toggleStar}
            className={cn(isStarred && "text-amber-500")}
          >
            <Star className={cn("size-4", isStarred && "fill-current")} />
          </IconButton>
          {saveState === "saving" ? (
            <span className="ml-1 shrink-0 text-[11px] text-chrome-muted">
              Saving…
            </span>
          ) : saveState === "saved" ? (
            <span className="ml-1 shrink-0 text-[11px] text-chrome-muted">
              Saved
            </span>
          ) : saveState === "error" ? (
            <span className="ml-1 shrink-0 text-[11px] text-red-500">
              Save failed
            </span>
          ) : saveState === "conflict" ? (
            <span className="ml-1 shrink-0 text-[11px] text-amber-600">
              Conflict
            </span>
          ) : null}
        </div>
      </div>

      <div className="hidden items-center gap-0.5 xl:flex">
        <ToolbarButton label="Relationship" disabled>
          <Workflow className="size-4" />
        </ToolbarButton>
        <ToolbarButton label="Boundary" disabled>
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
        <ToolbarButton label="Summary" disabled>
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
        <span className="mr-1 flex size-7 items-center justify-center rounded-full bg-gradient-to-br from-brand to-brand-strong text-[10px] font-semibold text-white">
          OX
        </span>
        <Button size="sm" disabled title="Sharing arrives in a later phase">
          <Share2 className="size-3.5" />
          Share
        </Button>

        <span className="mx-1 hidden h-4 w-px bg-chrome-border md:block" />

        <div className="hidden items-center md:flex">
          <IconButton label="Present" disabled>
            <Play className="size-4" />
          </IconButton>
          <IconButton label="Export" disabled>
            <Download className="size-4" />
          </IconButton>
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

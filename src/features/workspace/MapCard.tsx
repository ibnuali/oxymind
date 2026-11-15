import { useState, type ComponentType } from "react";
import {
  Copy,
  Ellipsis,
  ExternalLink,
  Pencil,
  RotateCcw,
  Star,
  Trash2,
} from "lucide-react";
import type { MapSummary } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import { useClickOutside } from "@/lib/useClickOutside";
import { cn } from "@/lib/utils";
import { MapThumbnail } from "./MapThumbnail";

export interface MapCardProps {
  map: MapSummary;
  view: "grid" | "list";
  mode: "active" | "trash";
  selected: boolean;
  selectionDisabled: boolean;
  onToggleSelection: () => void;
  onOrganize: () => void;
  onOpen: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onStar: () => void;
  onTrash: () => void;
  onRestore: () => void;
  onPurge: () => void;
}

function MenuItem({
  icon: Icon,
  label,
  danger,
  onSelect,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  danger?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors",
        danger
          ? "text-red-300 hover:bg-red-500/10"
          : "text-dash-muted hover:bg-white/[0.06] hover:text-dash-text",
      )}
    >
      <Icon className="size-3.5" />
      {label}
    </button>
  );
}

export function MapCard({
  map,
  view,
  mode,
  onOpen,
  selected,
  selectionDisabled,
  onToggleSelection,
  onOrganize,
  onRename,
  onDuplicate,
  onStar,
  onTrash,
  onRestore,
  onPurge,
}: MapCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useClickOutside<HTMLDivElement>(
    () => setMenuOpen(false),
    menuOpen,
  );

  const menu = (
    <div
      ref={menuRef}
      className="relative shrink-0"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label="Map actions"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((value) => !value)}
        className="flex size-7 items-center justify-center rounded-md text-dash-muted transition-colors hover:bg-white/[0.08] hover:text-dash-text"
      >
        <Ellipsis className="size-4" />
      </button>

      {menuOpen ? (
        <div className="absolute right-0 top-full z-30 mt-1 w-44 rounded-xl border border-dash-border bg-dash-card p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
          {mode === "active" ? (
            <>
              <MenuItem
                icon={ExternalLink}
                label="Open"
                onSelect={() => {
                  setMenuOpen(false);
                  onOpen();
                }}
              />
              <MenuItem
                icon={Pencil}
                label="Rename"
                onSelect={() => {
                  setMenuOpen(false);
                  onRename();
                }}
              />
              <MenuItem
                icon={Pencil}
                label="Move / edit tags"
                onSelect={() => {
                  setMenuOpen(false);
                  onOrganize();
                }}
              />
              <MenuItem
                icon={Copy}
                label="Duplicate"
                onSelect={() => {
                  setMenuOpen(false);
                  onDuplicate();
                }}
              />
              <MenuItem
                icon={Star}
                label={map.starred ? "Remove star" : "Add star"}
                onSelect={() => {
                  setMenuOpen(false);
                  onStar();
                }}
              />
              <div className="my-1 h-px bg-dash-border" />
              <MenuItem
                icon={Trash2}
                label="Move to trash"
                danger
                onSelect={() => {
                  setMenuOpen(false);
                  onTrash();
                }}
              />
            </>
          ) : (
            <>
              <MenuItem
                icon={RotateCcw}
                label="Restore"
                onSelect={() => {
                  setMenuOpen(false);
                  onRestore();
                }}
              />
              <div className="my-1 h-px bg-dash-border" />
              <MenuItem
                icon={Trash2}
                label="Delete forever"
                danger
                onSelect={() => {
                  setMenuOpen(false);
                  onPurge();
                }}
              />
            </>
          )}
        </div>
      ) : null}
    </div>
  );

  const checkbox = (
    <label
      className="inline-flex items-center gap-1 text-xs text-dash-muted"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <input
        type="checkbox"
        aria-label={`Select ${map.title}`}
        checked={selected}
        disabled={selectionDisabled}
        onChange={onToggleSelection}
      />
      Select
    </label>
  );
  const labels = map.tags.length ? (
    <p className="mt-1 truncate text-xs text-dash-muted">
      {map.tags.map((t) => t.name).join(" · ")}
    </p>
  ) : null;
  const star = map.starred ? (
    <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />
  ) : null;

  if (view === "list") {
    return (
      <div
        role="group"
        aria-label={
          mode === "trash" ? `${map.title}, deleted` : `Open ${map.title}`
        }
        onClick={mode === "active" ? onOpen : undefined}
        className="group flex cursor-pointer items-center gap-3 rounded-xl border border-dash-border bg-dash-card/50 px-3 py-2 transition-colors hover:border-[#3a3a42] hover:bg-dash-card"
      >
        {checkbox}
        <MapThumbnail
          seed={map.id}
          src={map.thumbnailUrl}
          className="hidden h-12 w-20 shrink-0 md:block"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={mode === "trash"}
              onClick={(e) => {
                e.stopPropagation();
                onOpen();
              }}
              className="min-w-0 truncate text-left text-[13px] font-medium text-dash-text focus-visible:outline-2 focus-visible:outline-brand"
            >
              {map.title}
            </button>
            {star}
          </div>
          {labels}
          <p className="mt-0.5 text-[11px] text-dash-muted">
            {mode === "trash"
              ? `Deleted ${relativeTime(map.trashedAt)}`
              : `Last opened: ${relativeTime(map.lastOpenedAt)}`}
          </p>
        </div>
        {menu}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={
        mode === "trash" ? `${map.title}, deleted` : `Open ${map.title}`
      }
      onClick={mode === "active" ? onOpen : undefined}
      className="group cursor-pointer rounded-xl border border-dash-border bg-dash-card/50 p-2.5 transition-colors hover:border-[#3a3a42] hover:bg-dash-card"
    >
      {checkbox}
      <MapThumbnail
        seed={map.id}
        src={map.thumbnailUrl}
        className="aspect-[16/9] w-full"
      />
      <div className="flex items-start justify-between gap-1 px-1 pt-2.5 pb-1">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={mode === "trash"}
              onClick={(e) => {
                e.stopPropagation();
                onOpen();
              }}
              className="min-w-0 truncate text-left text-[13px] font-medium text-dash-text focus-visible:outline-2 focus-visible:outline-brand"
            >
              {map.title}
            </button>
            {star}
          </div>
          {labels}
          <p className="mt-0.5 truncate text-[11px] text-dash-muted">
            {mode === "trash"
              ? `Deleted ${relativeTime(map.trashedAt)}`
              : `Last opened: ${relativeTime(map.lastOpenedAt)}`}
          </p>
        </div>
        {menu}
      </div>
    </div>
  );
}

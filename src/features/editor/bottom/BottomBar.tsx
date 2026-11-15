import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Gem,
  List,
  Maximize2,
  Plus,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

const ZOOM_OPTIONS = [
  { label: "25%", value: 0.25 },
  { label: "50%", value: 0.5 },
  { label: "75%", value: 0.75 },
  { label: "100%", value: 1 },
  { label: "150%", value: 1.5 },
  { label: "200%", value: 2 },
];

export interface BottomBarProps {
  sheetTitle: string;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onFit: () => void;
}

export function BottomBar({
  sheetTitle,
  zoom,
  onZoomChange,
  onFit,
}: BottomBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [menuOpen]);

  return (
    <footer className="relative flex h-9 shrink-0 items-center justify-between border-t border-chrome-border bg-[#fafafa] px-2.5">
      <div className="flex min-w-0 items-center gap-1">
        <div className="flex h-7 min-w-0 items-center gap-1.5 rounded-t-md bg-white px-3 text-[12px] font-medium text-chrome-text shadow-[0_-1px_2px_rgba(16,16,20,0.04)] ring-1 ring-chrome-border">
          <BrandMark className="size-3.5 shrink-0 text-brand" />
          <span className="max-w-[220px] truncate">{sheetTitle}</span>
        </div>
        <IconButton label="Add sheet" disabled>
          <Plus className="size-3.5" />
        </IconButton>
      </div>

      <div className="flex items-center gap-1">
        <div ref={menuRef} className="relative">
          <button
            type="button"
            aria-label="Zoom level"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((value) => !value)}
            className="flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-chrome-muted transition-colors outline-none hover:bg-chrome-hover hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <span className="tabular-nums">{Math.round(zoom * 100)}%</span>
            <ChevronDown className="size-3" />
          </button>

          {menuOpen ? (
            <div className="absolute right-0 bottom-full mb-1 w-28 rounded-lg border border-chrome-border bg-white p-1 shadow-[0_10px_30px_rgba(16,16,20,0.14)]">
              {ZOOM_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    onZoomChange(option.value);
                    setMenuOpen(false);
                  }}
                  className={cn(
                    "flex h-7 w-full items-center justify-between rounded-md px-2 text-[12px] text-chrome-text transition-colors hover:bg-chrome-hover",
                    Math.abs(zoom - option.value) < 0.001 && "bg-chrome-hover",
                  )}
                >
                  <span>{option.label}</span>
                  {Math.abs(zoom - option.value) < 0.001 ? (
                    <span className="size-1.5 rounded-full bg-brand" />
                  ) : null}
                </button>
              ))}
              <div className="my-1 h-px bg-chrome-border" />
              <button
                type="button"
                onClick={() => {
                  onFit();
                  setMenuOpen(false);
                }}
                className="flex h-7 w-full items-center rounded-md px-2 text-[12px] text-chrome-text transition-colors hover:bg-chrome-hover"
              >
                Fit to screen
              </button>
            </div>
          ) : null}
        </div>

        <IconButton label="Fit to screen" onClick={onFit}>
          <Maximize2 className="size-3.5" />
        </IconButton>

        <button
          type="button"
          disabled
          title="Outliner — available in a later phase"
          className="hidden h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-chrome-muted transition-colors outline-none hover:bg-chrome-hover disabled:pointer-events-none disabled:opacity-70 sm:flex"
        >
          <List className="size-3.5" />
          Outliner
        </button>

        <span className="ml-1 flex h-7 items-center gap-1.5 rounded-md border border-chrome-border bg-white px-2 text-[11px] text-chrome-muted">
          <Gem className="size-3.5 text-[#8b5cf6]" />
          10 Credits
        </span>
      </div>
    </footer>
  );
}

import { useState } from "react";
import type { MarkerGroup, Sheet } from "@shared/doc";
import {
  MARKER_GROUPS,
  SYMBOL_GLYPHS,
  markerColor,
} from "@shared/markers";
import { findTopic } from "@shared/tree";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useEditorStoreApi } from "../EditorStoreProvider";
import { setTopicSticker, toggleMarker } from "../actions";
import { MarkerBadge } from "../canvas/MarkerBadge";
import { cn } from "@/lib/utils";
import { PanelShell } from "./PanelShell";

type PanelTab = "marker" | "sticker" | "illustration";

const STICKERS = [
  "😀",
  "🚀",
  "💡",
  "🎯",
  "🔥",
  "✅",
  "⭐",
  "📌",
  "🧩",
  "📈",
  "🛠️",
  "🌈",
];

const ILLUSTRATIONS = [
  "🧠",
  "🗺️",
  "📚",
  "🏆",
  "⚙️",
  "🌱",
  "🔍",
  "🧭",
  "💎",
  "🎨",
];

function markerValue(group: MarkerGroup, value: string) {
  return { group, value };
}

export function MarkerPanel({
  sheet,
  selectedIds,
  onClose,
}: {
  sheet: Sheet;
  selectedIds: string[];
  onClose: () => void;
}) {
  const store = useEditorStoreApi();
  const [tab, setTab] = useState<PanelTab>("marker");
  const [legendOpen, setLegendOpen] = useState(false);

  const primary = selectedIds[0]
    ? findTopic(sheet.root, selectedIds[0])
    : undefined;
  const disabled = selectedIds.length === 0;

  const isActive = (group: MarkerGroup, value: string) =>
    primary?.markers?.some(
      (marker) => marker.group === group && marker.value === value,
    ) ?? false;

  const applyMarker = (group: MarkerGroup, value: string) => {
    if (disabled) return;
    toggleMarker(store, selectedIds, markerValue(group, value));
  };

  const applySticker = (sticker: string | null) => {
    if (disabled) return;
    setTopicSticker(store, selectedIds, sticker);
  };

  return (
    <>
      <PanelShell
        title={
          tab === "marker"
            ? "Marker"
            : tab === "sticker"
              ? "Sticker"
              : "Illustration"
        }
        subtitle={
          disabled
            ? "Select a topic first"
            : `${selectedIds.length} topic${selectedIds.length === 1 ? "" : "s"} selected`
        }
        onClose={onClose}
      >
        <div className="flex border-b border-chrome-border">
          {(
            [
              ["marker", "Marker"],
              ["sticker", "Sticker"],
              ["illustration", "Illustration"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                "flex-1 border-b-2 px-2 py-2.5 text-[11px] font-medium transition-colors",
                tab === id
                  ? "border-brand text-chrome-text"
                  : "border-transparent text-chrome-muted hover:text-chrome-text",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-3">
          {tab === "marker" ? (
            <>
              <button
                type="button"
                onClick={() => setLegendOpen(true)}
                className="mb-3 w-full rounded-md border border-chrome-border px-2 py-1.5 text-[11px] text-chrome-text transition-colors hover:bg-chrome-hover"
              >
                Show Legend
              </button>

              {MARKER_GROUPS.map((group) => (
                <section key={group.id} className="mb-4">
                  <h3 className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-chrome-text">
                    <span className="text-chrome-muted">▾</span>
                    {group.label}
                  </h3>
                  <div
                    className={cn(
                      "touch-grid grid gap-1.5",
                      group.id === "symbol" || group.id === "task"
                        ? "grid-cols-7"
                        : "grid-cols-7",
                    )}
                  >
                    {group.values.map((value) => {
                      const marker = markerValue(group.id, value);
                      const active = isActive(group.id, value);
                      return (
                        <button
                          key={value}
                          type="button"
                          disabled={disabled}
                          aria-label={`${group.label} ${value}`}
                          title={`${group.label} ${value}`}
                          onClick={() => applyMarker(group.id, value)}
                          className={cn(
                            "flex size-7 items-center justify-center rounded-full border transition-colors",
                            active
                              ? "border-brand bg-brand/10"
                              : "border-transparent hover:bg-chrome-hover",
                            disabled && "opacity-40",
                          )}
                        >
                          {group.id === "tag" ? (
                            <span
                              className="size-3 rounded-full"
                              style={{ background: markerColor(marker) }}
                            />
                          ) : group.id === "priority" ? (
                            <span
                              className="flex size-4 items-center justify-center rounded-full text-[9px] font-bold text-white"
                              style={{ background: markerColor(marker) }}
                            >
                              {value}
                            </span>
                          ) : (
                            <MarkerBadge marker={marker} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </>
          ) : (
            <>
              <p className="mb-3 text-[11px] leading-relaxed text-chrome-muted">
                {tab === "sticker"
                  ? "Add a sticker to the selected topics."
                  : "Add a decorative illustration to the selected topics."}
              </p>
              <div className="touch-grid grid grid-cols-5 gap-1.5">
                {(tab === "sticker" ? STICKERS : ILLUSTRATIONS).map(
                  (sticker) => (
                    <button
                      key={sticker}
                      type="button"
                      disabled={disabled}
                      onClick={() => applySticker(sticker)}
                      className={cn(
                        "flex aspect-square items-center justify-center rounded-lg border text-lg transition-colors",
                        primary?.sticker === sticker
                          ? "border-brand bg-brand/10"
                          : "border-chrome-border hover:bg-chrome-hover",
                        disabled && "opacity-40",
                      )}
                    >
                      {sticker}
                    </button>
                  ),
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-3 w-full"
                disabled={disabled}
                onClick={() => applySticker(null)}
              >
                Remove sticker
              </Button>
            </>
          )}
        </div>
      </PanelShell>

      <Modal
        open={legendOpen}
        title="Marker legend"
        description="Markers add status, priority, and context to a topic."
        onClose={() => setLegendOpen(false)}
        className="max-w-md"
        footer={
          <Button size="sm" onClick={() => setLegendOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="space-y-3">
          {MARKER_GROUPS.map((group) => (
            <div key={group.id}>
              <h3 className="text-[12px] font-medium text-dash-text">
                {group.label}
              </h3>
              <p className="mt-0.5 text-[11px] text-dash-muted">
                {group.id === "priority"
                  ? "Priority 1 is highest; 7 is lowest."
                  : group.id === "task"
                    ? "Task progress from 0% to done."
                    : group.id === "tag"
                      ? "Color tags for grouping and filtering."
                      : group.id === "flag"
                        ? "Flag topics that need attention."
                        : group.id === "star"
                          ? "Star important topics."
                          : group.id === "people"
                            ? "Assign a person or owner."
                            : `Symbols: ${group.values
                                .map((value) => SYMBOL_GLYPHS[value] ?? value)
                                .join(" ")}`}
              </p>
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
}

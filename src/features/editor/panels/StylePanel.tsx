import type { ReactNode } from "react";
import type { LayoutMode, Sheet, TopicShape } from "@shared/doc";
import { findTopic } from "@shared/tree";
import { THEMES, type Theme } from "@shared/themes";
import { Button } from "@/components/ui/button";
import { useEditorStoreApi } from "../EditorStoreProvider";
import {
  resetTopicStyle,
  setAllCollapsed,
  setDocTheme,
  setSheetLayout,
  setTopicImage,
  updateTopicStyle,
} from "../actions";
import { cn } from "@/lib/utils";
import { PanelShell } from "./PanelShell";

const FILLS = [
  { label: "White", value: "#ffffff" },
  { label: "Violet", value: "#f3efff" },
  { label: "Blue", value: "#eff6ff" },
  { label: "Green", value: "#ecfdf5" },
  { label: "Amber", value: "#fffbeb" },
  { label: "Rose", value: "#fff1f2" },
  { label: "Dark", value: "#27272a" },
  { label: "Brand", value: "#6d3fd6" },
];

const TEXT_COLORS = [
  { label: "Ink", value: "#27272a" },
  { label: "White", value: "#ffffff" },
  { label: "Violet", value: "#6d3fd6" },
  { label: "Blue", value: "#2563eb" },
  { label: "Green", value: "#15803d" },
  { label: "Red", value: "#dc2626" },
];

const BORDERS = [
  { label: "Violet", value: "#7c5cff" },
  { label: "Blue", value: "#3b82f6" },
  { label: "Green", value: "#22c55e" },
  { label: "Amber", value: "#f59e0b" },
  { label: "Red", value: "#ef4444" },
  { label: "Gray", value: "#a1a1aa" },
];

const SHAPES: { id: TopicShape | "default"; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "rounded", label: "Rounded" },
  { id: "capsule", label: "Capsule" },
  { id: "plain", label: "Plain" },
  { id: "underline", label: "Underline" },
];

const FONT_SIZES = [12, 13, 14, 16, 18, 22];

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mb-5">
      <h3 className="mb-2 text-[10px] font-semibold tracking-[0.14em] text-chrome-muted uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Swatches({
  values,
  active,
  onSelect,
}: {
  values: { label: string; value: string }[];
  active: string | undefined;
  onSelect: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-label={item.label}
          title={item.label}
          onClick={() => onSelect(item.value)}
          className={cn(
            "size-6 rounded-md border transition-transform hover:scale-105",
            active === item.value
              ? "border-brand ring-2 ring-brand/30"
              : "border-black/10",
          )}
          style={{ background: item.value }}
        />
      ))}
    </div>
  );
}

export function StylePanel({
  sheet,
  themeId,
  selectedIds,
  onClose,
}: {
  sheet: Sheet;
  themeId: string;
  selectedIds: string[];
  onClose: () => void;
}) {
  const store = useEditorStoreApi();
  const primary = selectedIds[0]
    ? findTopic(sheet.root, selectedIds[0])
    : undefined;
  const style = primary?.style;
  const image = primary?.image;

  const apply = (patch: Parameters<typeof updateTopicStyle>[2]) => {
    if (selectedIds.length === 0) return;
    updateTopicStyle(store, selectedIds, patch);
  };

  return (
    <PanelShell
      title="Style"
      subtitle={
        selectedIds.length > 0
          ? `Applies to ${selectedIds.length} topic${selectedIds.length === 1 ? "" : "s"}`
          : "Select a topic to style"
      }
      onClose={onClose}
    >
      <div className="p-3">
        {selectedIds.length === 0 ? (
          <p className="mb-5 rounded-lg border border-dashed border-chrome-border px-3 py-5 text-center text-[12px] text-chrome-muted">
            Select a topic to change its fill, border, shape, and text.
          </p>
        ) : (
          <>
            <Section title="Fill">
              <Swatches
                values={FILLS}
                active={style?.fill}
                onSelect={(value) => apply({ fill: value })}
              />
              <button
                type="button"
                onClick={() => apply({ fill: undefined })}
                className="mt-2 text-[11px] text-chrome-muted hover:text-chrome-text"
              >
                Reset fill
              </button>
            </Section>

            <Section title="Border">
              <Swatches
                values={BORDERS}
                active={style?.border}
                onSelect={(value) => apply({ border: value })}
              />
              <div className="mt-2 flex gap-1.5">
                {(["solid", "dashed"] as const).map((borderStyle) => (
                  <button
                    key={borderStyle}
                    type="button"
                    onClick={() => apply({ borderStyle })}
                    className={cn(
                      "flex-1 rounded-md border px-2 py-1 text-[11px] capitalize",
                      style?.borderStyle === borderStyle
                        ? "border-brand bg-brand/10 text-chrome-text"
                        : "border-chrome-border text-chrome-muted hover:bg-chrome-hover",
                    )}
                  >
                    {borderStyle}
                  </button>
                ))}
              </div>
            </Section>

            <Section title="Text">
              <Swatches
                values={TEXT_COLORS}
                active={style?.text}
                onSelect={(value) => apply({ text: value })}
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {FONT_SIZES.map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => apply({ fontSize: size })}
                    className={cn(
                      "rounded-md border px-2 py-1 text-[11px]",
                      style?.fontSize === size
                        ? "border-brand bg-brand/10 text-chrome-text"
                        : "border-chrome-border text-chrome-muted hover:bg-chrome-hover",
                    )}
                  >
                    {size}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => apply({ bold: !style?.bold || undefined })}
                  className={cn(
                    "rounded-md border px-2 py-1 text-[11px] font-bold",
                    style?.bold
                      ? "border-brand bg-brand/10 text-chrome-text"
                      : "border-chrome-border text-chrome-muted hover:bg-chrome-hover",
                  )}
                >
                  B
                </button>
              </div>
            </Section>

            <Section title="Shape">
              <div className="grid grid-cols-3 gap-1.5">
                {SHAPES.map((shape) => (
                  <button
                    key={shape.id}
                    type="button"
                    onClick={() =>
                      apply({
                        shape:
                          shape.id === "default"
                            ? undefined
                            : (shape.id as TopicShape),
                      })
                    }
                    className={cn(
                      "rounded-md border px-1 py-1.5 text-[10px]",
                      (shape.id === "default"
                        ? style?.shape === undefined
                        : style?.shape === shape.id)
                        ? "border-brand bg-brand/10 text-chrome-text"
                        : "border-chrome-border text-chrome-muted hover:bg-chrome-hover",
                    )}
                  >
                    {shape.label}
                  </button>
                ))}
              </div>
            </Section>

            {image ? (
              <Section title="Image">
                <div className="flex gap-1.5">
                  {[140, 220, 320].map((width) => (
                    <button
                      key={width}
                      type="button"
                      onClick={() =>
                        setTopicImage(store, primary!.id, {
                          ...image,
                          displayWidth: width,
                        })
                      }
                      className={cn(
                        "flex-1 rounded-md border px-2 py-1.5 text-[11px]",
                        (image.displayWidth ??
                          Math.min(image.width || 200, 200)) === width
                          ? "border-brand bg-brand/10 text-chrome-text"
                          : "border-chrome-border text-chrome-muted hover:bg-chrome-hover",
                      )}
                    >
                      {width === 140
                        ? "Small"
                        : width === 220
                          ? "Medium"
                          : "Large"}
                    </button>
                  ))}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 w-full"
                  onClick={() => setTopicImage(store, primary!.id, undefined)}
                >
                  Remove image
                </Button>
              </Section>
            ) : null}

            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => resetTopicStyle(store, selectedIds)}
            >
              Reset topic style
            </Button>
          </>
        )}

        <div className="my-5 h-px bg-chrome-border" />

        <Section title="Map theme">
          <div className="grid grid-cols-3 gap-1.5">
            {THEMES.map((theme: Theme) => (
              <button
                key={theme.id}
                type="button"
                onClick={() => setDocTheme(store, theme.id)}
                className={cn(
                  "rounded-lg border p-2 text-left text-[10px]",
                  themeId === theme.id
                    ? "border-brand ring-2 ring-brand/20"
                    : "border-chrome-border hover:bg-chrome-hover",
                )}
              >
                <span
                  className="mb-1 block h-5 rounded"
                  style={{
                    background: `linear-gradient(135deg, ${theme.branchColors[0]}, ${theme.branchColors[1]})`,
                  }}
                />
                {theme.name}
              </button>
            ))}
          </div>
        </Section>

        <Section title="Layout">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ["unbalanced", "Right"],
                ["balanced", "Balanced"],
                ["org", "Org"],
              ] as const
            ).map(([layout, label]) => (
              <button
                key={layout}
                type="button"
                onClick={() => setSheetLayout(store, layout as LayoutMode)}
                className={cn(
                  "rounded-md border px-1 py-1.5 text-[10px]",
                  sheet.layout === layout
                    ? "border-brand bg-brand/10 text-chrome-text"
                    : "border-chrome-border text-chrome-muted hover:bg-chrome-hover",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </Section>

        <Section title="Branches">
          <div className="flex gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={() => setAllCollapsed(store, true)}
            >
              Collapse all
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={() => setAllCollapsed(store, false)}
            >
              Expand all
            </Button>
          </div>
        </Section>
      </div>
    </PanelShell>
  );
}

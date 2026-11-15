import { Plus } from "lucide-react";
import type { LayoutResult } from "@shared/layout";

function PlusButton({
  x,
  y,
  label,
  onClick,
}: {
  x: number;
  y: number;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-topic-plus
      className="absolute z-10 flex size-5 items-center justify-center rounded-full bg-[#3b82f6] text-white shadow-[0_2px_6px_rgba(37,99,235,0.4)] transition-colors outline-none hover:bg-[#2563eb] focus-visible:ring-2 focus-visible:ring-white"
      style={{ left: x, top: y }}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onDoubleClick={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      <Plus className="size-3" strokeWidth={2.5} />
    </button>
  );
}

export interface SelectionOverlayProps {
  layout: LayoutResult;
  selectedId: string | undefined;
  editing: boolean;
  onAddChild: () => void;
  onAddSibling: () => void;
}

export function SelectionOverlay({
  layout,
  selectedId,
  editing,
  onAddChild,
  onAddSibling,
}: SelectionOverlayProps) {
  if (!selectedId || editing) return null;

  const node = layout.nodes.get(selectedId);
  if (!node) return null;

  return (
    <>
      <PlusButton
        x={node.x + node.w / 2 - 10}
        y={node.y + node.h + 8}
        label="Add subtopic"
        onClick={onAddChild}
      />
      {node.depth > 0 ? (
        <PlusButton
          x={node.x + node.w + 8}
          y={node.y + node.h / 2 - 10}
          label="Add sibling topic"
          onClick={onAddSibling}
        />
      ) : null}
    </>
  );
}

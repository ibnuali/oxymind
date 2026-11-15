import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Sheet, Topic } from "@shared/doc";
import { PanelShell } from "./PanelShell";
import { cn } from "@/lib/utils";

function OutlinerRow({
  topic,
  depth,
  selectedIds,
  onFocus,
  onToggle,
}: {
  topic: Topic;
  depth: number;
  selectedIds: string[];
  onFocus: (id: string) => void;
  onToggle: (id: string) => void;
}) {
  const selected = selectedIds.includes(topic.id);
  const hasChildren = topic.children.length > 0;

  return (
    <div>
      <div
        className={cn(
          "group flex items-center gap-0.5 rounded-md py-1 pr-1.5 transition-colors",
          selected ? "bg-brand/10 text-chrome-text" : "hover:bg-chrome-hover",
        )}
        style={{ paddingLeft: 4 + Math.min(depth,6) * 12 }}
      >
        {hasChildren ? (
          <button
            type="button"
            aria-label={topic.collapsed ? "Expand" : "Collapse"}
            onClick={() => onToggle(topic.id)}
            className="flex size-5 shrink-0 items-center justify-center rounded text-chrome-muted hover:text-chrome-text"
          >
            {topic.collapsed ? (
              <ChevronRight className="size-3.5" />
            ) : (
              <ChevronDown className="size-3.5" />
            )}
          </button>
        ) : (
          <span className="size-5 shrink-0" />
        )}

        <button
          type="button"
          onClick={() => onFocus(topic.id)}
          className="flex min-w-0 flex-1 items-center gap-1 text-left text-[12px]"
        >
          {topic.sticker ? (
            <span className="shrink-0 text-[12px]">{topic.sticker}</span>
          ) : null}
          <span
            className={cn(
              "truncate",
              topic.text ? "text-chrome-text" : "text-chrome-muted/70",
            )}
          >
            {topic.text || "Untitled"}
          </span>
          {topic.markers?.length ? (
            <span className="ml-1 flex shrink-0 items-center gap-0.5 text-[9px] text-chrome-muted">
              {topic.markers.length}
            </span>
          ) : null}
        </button>
      </div>

      {!topic.collapsed
        ? topic.children.map((child) => (
            <OutlinerRow
              key={child.id}
              topic={child}
              depth={depth + 1}
              selectedIds={selectedIds}
              onFocus={onFocus}
              onToggle={onToggle}
            />
          ))
        : null}
    </div>
  );
}

export function OutlinerPanel({
  sheet,
  selectedIds,
  onFocus,
  onToggle,
  onClose,
}: {
  sheet: Sheet;
  selectedIds: string[];
  onFocus: (id: string) => void;
  onToggle: (id: string) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState("");

  return (
    <PanelShell
      title="Outliner"
      subtitle={`${sheet.title} · ${countTopics(sheet.root)} topics`}
      onClose={onClose}
    >
      <div className="border-b border-chrome-border p-2">
        <input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter topics"
          className="h-8 w-full rounded-md border border-chrome-border bg-white px-2 text-[12px] text-chrome-text outline-none placeholder:text-chrome-muted/70 focus:border-brand/60 focus:ring-2 focus:ring-brand/15"
        />
      </div>
      <div className="p-1.5">
        {filter.trim() ? (
          <FilterResults
            topic={sheet.root}
            filter={filter}
            onFocus={onFocus}
          />
        ) : (
          <OutlinerRow
            topic={sheet.root}
            depth={0}
            selectedIds={selectedIds}
            onFocus={onFocus}
            onToggle={onToggle}
          />
        )}
      </div>
    </PanelShell>
  );
}

function countTopics(topic: Topic): number {
  let count = 1;
  for (const child of topic.children) count += countTopics(child);
  return count;
}

function FilterResults({
  topic,
  filter,
  onFocus,
}: {
  topic: Topic;
  filter: string;
  onFocus: (id: string) => void;
}) {
  const query = filter.trim().toLowerCase();
  if (!query) return null;

  const matches: { topic: Topic; depth: number }[] = [];

  const visit = (current: Topic, depth: number) => {
    if (
      current.text.toLowerCase().includes(query) ||
      current.note?.toLowerCase().includes(query)
    ) {
      matches.push({ topic: current, depth });
    }
    for (const child of current.children) visit(child, depth + 1);
  };

  visit(topic, 0);

  return (
    <div className="mt-2 border-t border-chrome-border pt-1.5">
      {matches.slice(0, 30).map(({ topic: match, depth }) => (
        <button
          key={match.id}
          type="button"
          onClick={() => onFocus(match.id)}
          className="flex w-full items-center gap-1 rounded-md px-2 py-1 text-left text-[12px] text-chrome-text hover:bg-chrome-hover"
          style={{ paddingLeft: 8 + Math.min(depth, 6) * 8 }}
        >
          <span className="truncate">{match.text || "Untitled"}</span>
        </button>
      ))}
      {matches.length === 0 ? (
        <p className="px-2 py-3 text-center text-[11px] text-chrome-muted">
          No matching topics
        </p>
      ) : null}
    </div>
  );
}

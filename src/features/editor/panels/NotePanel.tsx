import { useEffect, useState } from "react";
import { Link2, StickyNote, Trash2 } from "lucide-react";
import type { Sheet } from "@shared/doc";
import { findTopic } from "@shared/tree";
import { Button } from "@/components/ui/button";
import { useEditorStoreApi } from "../EditorStoreProvider";
import { setTopicLink, setTopicNote } from "../actions";
import { PanelShell } from "./PanelShell";

export function NotePanel({
  sheet,
  selectedIds,
  onClose,
}: {
  sheet: Sheet;
  selectedIds: string[];
  onClose: () => void;
}) {
  const store = useEditorStoreApi();
  const primary =
    selectedIds.length === 1 ? findTopic(sheet.root, selectedIds[0]!) : undefined;
  const [link, setLink] = useState(primary?.link ?? "");
  const safeLink =
    primary?.link && /^https?:\/\//i.test(primary.link)
      ? primary.link
      : undefined;

  useEffect(() => {
    setLink(primary?.link ?? "");
  }, [primary?.id, primary?.link]);

  const commitLink = () => {
    if (!primary) return;
    const trimmed = link.trim();
    const normalized =
      trimmed && !/^https?:\/\//i.test(trimmed)
        ? `https://${trimmed}`
        : trimmed;
    setTopicLink(store, primary.id, normalized);
    setLink(normalized);
  };

  return (
    <PanelShell
      title="Note & link"
      subtitle={primary?.text || "Select one topic"}
      onClose={onClose}
    >
      <div className="space-y-5 p-3">
        {!primary ? (
          <p className="rounded-lg border border-dashed border-chrome-border px-3 py-6 text-center text-[12px] text-chrome-muted">
            Select a single topic to add notes and links.
          </p>
        ) : (
          <>
            <section>
              <label
                htmlFor="topic-note"
                className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.1em] text-chrome-muted uppercase"
              >
                <StickyNote className="size-3.5" />
                Note
              </label>
              <textarea
                id="topic-note"
                value={primary.note ?? ""}
                onChange={(event) =>
                  setTopicNote(store, primary.id, event.target.value)
                }
                placeholder="Add context, details, or a short description…"
                rows={6}
                className="w-full resize-none rounded-lg border border-chrome-border bg-white px-3 py-2 text-[12px] leading-relaxed text-chrome-text outline-none placeholder:text-chrome-muted/70 focus:border-brand/60 focus:ring-2 focus:ring-brand/15"
              />
              {primary.note ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 w-full"
                  onClick={() => setTopicNote(store, primary.id, "")}
                >
                  Remove note
                </Button>
              ) : null}
            </section>

            <section>
              <label
                htmlFor="topic-link"
                className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.1em] text-chrome-muted uppercase"
              >
                <Link2 className="size-3.5" />
                Link
              </label>
              <input
                id="topic-link"
                value={link}
                onChange={(event) => setLink(event.target.value)}
                onBlur={commitLink}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitLink();
                  }
                }}
                placeholder="https://example.com"
                className="h-9 w-full rounded-lg border border-chrome-border bg-white px-3 text-[12px] text-chrome-text outline-none placeholder:text-chrome-muted/70 focus:border-brand/60 focus:ring-2 focus:ring-brand/15"
              />
              {safeLink ? (
                <div className="mt-2 flex gap-2">
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 truncate rounded-md border border-chrome-border px-2 py-1.5 text-center text-[11px] text-[#2563eb] hover:bg-chrome-hover"
                  >
                    Open link
                  </a>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label="Remove link"
                    onClick={() => {
                      setTopicLink(store, primary.id, "");
                      setLink("");
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ) : null}
            </section>
          </>
        )}
      </div>
    </PanelShell>
  );
}

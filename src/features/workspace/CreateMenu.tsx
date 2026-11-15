import { useState } from "react";
import { ChevronDown, FilePlus2, LayoutTemplate, Plus } from "lucide-react";
import { TEMPLATE_CATALOG } from "@shared/templates";
import { Button } from "@/components/ui/button";
import { useClickOutside } from "@/lib/useClickOutside";

export function CreateMenu({
  onCreate,
  onImport,
  pending,
}: {
  onCreate: (templateId: string) => void;
  onImport: () => void;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside<HTMLDivElement>(() => setOpen(false), open);

  const templates = TEMPLATE_CATALOG.filter(
    (template) => template.id !== "blank",
  );

  return (
    <div ref={ref} className="relative">
      <Button
        onClick={() => setOpen((value) => !value)}
        disabled={pending}
        aria-expanded={open}
        className="shrink-0"
      >
        <Plus className="size-4" />
        Create New
        <ChevronDown className="size-3.5 opacity-70" />
      </Button>

      {open ? (
        <div className="absolute right-0 top-full z-30 mt-2 w-64 rounded-xl border border-dash-border bg-dash-card p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.5)]">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onCreate("blank");
            }}
            className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06]"
          >
            <span className="mt-0.5 flex size-7 items-center justify-center rounded-md border border-dash-border bg-dash-bg text-dash-muted">
              <FilePlus2 className="size-3.5" />
            </span>
            <span>
              <span className="block text-[12px] font-medium text-dash-text">
                Blank map
              </span>
              <span className="mt-0.5 block text-[11px] text-dash-muted">
                Start from a central topic
              </span>
            </span>
          </button>

          <button
            type="button"
            className="w-full rounded-lg px-2.5 py-2 text-left text-sm text-dash-text hover:bg-white/[0.06]"
            onClick={() => {
              setOpen(false);
              onImport();
            }}
          >
            Import JSON or Markdown…
          </button>
          <div className="my-1 h-px bg-dash-border" />

          <p className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold tracking-[0.14em] text-dash-muted uppercase">
            <LayoutTemplate className="size-3" />
            Templates
          </p>

          {templates.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => {
                setOpen(false);
                onCreate(template.id);
              }}
              className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06]"
            >
              <span
                className="mt-1 size-2.5 shrink-0 rounded-full"
                style={{ background: template.accent }}
              />
              <span className="min-w-0">
                <span className="block text-[12px] font-medium text-dash-text">
                  {template.name}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-dash-muted">
                  {template.description}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

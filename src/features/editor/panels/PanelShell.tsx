import type { ReactNode } from "react";
import { X } from "lucide-react";

export function PanelShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <aside className="flex w-[280px] shrink-0 flex-col border-l border-chrome-border bg-white text-chrome-text">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-chrome-border px-3">
        <div className="min-w-0">
          <h2 className="truncate text-[13px] font-semibold">{title}</h2>
          {subtitle ? (
            <p className="truncate text-[10px] text-chrome-muted">
              {subtitle}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          aria-label="Close panel"
          onClick={onClose}
          className="flex size-7 items-center justify-center rounded-md text-chrome-muted transition-colors hover:bg-chrome-hover hover:text-chrome-text"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </aside>
  );
}

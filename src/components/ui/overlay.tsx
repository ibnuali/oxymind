import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { useVisualViewport } from "@/lib/useVisualViewport";
const stack: HTMLElement[] = [];
// Opening order survives docked/modal transitions.
const openingOrder = new Map<HTMLElement, number>();
let nextOrder = 0;
const saved = new Map<HTMLElement, boolean>();
let overflow = "";
let observer: MutationObserver | undefined;
export function isModalOverlayActive() {
  return stack.length > 0;
}
function syncInert() {
  const top = stack.at(-1);
  stack.forEach((host, index) => {
    const backdrop = host.firstElementChild;
    if (backdrop instanceof HTMLElement)
      backdrop.style.zIndex = String(50 + index);
  });
  for (const child of Array.from(document.body.children)) {
    if (!(child instanceof HTMLElement)) continue;
    if (!saved.has(child)) saved.set(child, child.inert);
    child.inert = child !== top;
  }
}
const selector =
  'button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';
function items(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLElement>(selector)).filter(
    (element) => {
      if (element.closest('[hidden], [inert], [aria-hidden="true"]'))
        return false;
      for (
        let ancestor: HTMLElement | null = element;
        ancestor;
        ancestor = ancestor.parentElement
      ) {
        const style = getComputedStyle(ancestor);
        if (style.display === "none" || style.visibility === "hidden")
          return false;
        if (ancestor === panel) break;
      }
      return true;
    },
  );
}

export interface OverlayProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  placement?: "center" | "right" | "fullscreen";
  className?: string;
  /** Keep the same content host when switching between modal and docked panel. */
  docked?: boolean;
}
export function Overlay({
  open,
  onClose,
  title,
  children,
  placement = "center",
  className,
  docked = false,
}: OverlayProps) {
  const [host] = useState(() => document.createElement("div"));
  const dock = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();
  const viewport = useVisualViewport();
  useEffect(() => {
    if (!open) return;
    openingOrder.set(host, nextOrder++);
    return () => {
      openingOrder.delete(host);
    };
  }, [open, host]);
  useEffect(() => {
    if (!open) return;
    (docked ? dock.current : document.body)?.appendChild(host);
    return () => host.remove();
  }, [open, host, docked]);
  useEffect(() => {
    if (!open || docked) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (!stack.length) {
      overflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      observer = new MutationObserver(syncInert);
      observer.observe(document.body, { childList: true });
    }
    stack.push(host);
    stack.sort((a, b) => openingOrder.get(a)! - openingOrder.get(b)!);
    syncInert();
    const frame = requestAnimationFrame(() => {
      if (stack.at(-1) === host && panel.current)
        (items(panel.current)[0] ?? panel.current).focus();
    });
    const key = (e: KeyboardEvent) => {
      if (stack.at(-1) !== host || e.isComposing) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close.current();
      }
      if (e.key === "Tab" && panel.current) {
        const controls = items(panel.current),
          first = controls[0] ?? panel.current,
          last = controls.at(-1) ?? panel.current;
        if (
          e.shiftKey
            ? document.activeElement === first ||
              document.activeElement === panel.current ||
              !panel.current.contains(document.activeElement)
            : document.activeElement === last ||
              !panel.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    document.addEventListener("keydown", key, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", key, true);
      const wasTop = stack.at(-1) === host;
      const index = stack.indexOf(host);
      if (index >= 0) stack.splice(index, 1);
      host.inert = saved.get(host) ?? false;
      saved.delete(host);
      if (stack.length) syncInert();
      else {
        observer?.disconnect();
        for (const [element, inert] of saved) element.inert = inert;
        saved.clear();
        document.body.style.overflow = overflow;
      }
      if (!wasTop) return;
      const fallback =
        stack.at(-1)?.querySelector<HTMLElement>('[role="dialog"]') ??
        document.querySelector<HTMLElement>(
          "main button, main a, button, a[href]",
        );
      if (
        previous?.isConnected &&
        !previous.closest("[inert]") &&
        (!stack.length || stack.at(-1)!.contains(previous))
      )
        previous.focus();
      else fallback?.focus();
    };
  }, [open, docked, host]);
  if (!open) return null;
  const content = (
    <div
      ref={panel}
      role={docked ? "complementary" : "dialog"}
      aria-modal={docked ? undefined : true}
      aria-labelledby={titleId}
      tabIndex={-1}
      className={cn(
        "overlay-panel flex min-h-0 flex-col border border-dash-border bg-dash-card text-dash-text shadow-2xl outline-none",
        placement === "center"
          ? "w-full max-w-sm rounded-2xl p-5"
          : placement === "right"
            ? "ml-auto h-full w-full max-w-[360px] p-4"
            : "h-full w-full p-4",
        className,
      )}
    >
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
        <h2 id={titleId} className="min-w-0 break-words font-semibold">
          {title}
        </h2>
        <button
          type="button"
          aria-label={`Close ${title}`}
          onClick={onClose}
          className="shrink-0 rounded px-3 py-2"
        >
          ✕
        </button>
      </div>
      {children}
    </div>
  );
  return (
    <>
      <div
        ref={dock}
        className={
          docked
            ? "flex min-h-0 w-[280px] shrink-0 [&>div]:flex [&>div]:min-h-0 [&>div]:w-full"
            : "hidden"
        }
      />
      {createPortal(
        <div
          className={
            docked
              ? "flex min-h-0 w-full"
              : "fixed z-50 flex bg-black/60 p-3 backdrop-blur-sm"
          }
          style={
            docked
              ? undefined
              : {
                  top: viewport.offsetTop,
                  left: viewport.offsetLeft,
                  width: viewport.width,
                  height: viewport.height,
                  alignItems: placement === "center" ? "center" : undefined,
                  justifyContent: "center",
                  paddingTop: "max(.75rem, env(safe-area-inset-top))",
                  paddingBottom: "max(.75rem, env(safe-area-inset-bottom))",
                  paddingLeft: "max(.75rem, env(safe-area-inset-left))",
                  paddingRight: "max(.75rem, env(safe-area-inset-right))",
                }
          }
          onPointerDown={(e) => {
            e.stopPropagation();
            if (
              !docked &&
              e.target === e.currentTarget &&
              stack.at(-1) === host
            )
              onClose();
          }}
        >
          {content}
        </div>,
        host,
      )}
    </>
  );
}

import type { ReactNode } from "react";
import { Overlay } from "@/components/ui/overlay";
import { useResponsiveLayout } from "@/lib/useResponsiveLayout";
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
  const { compact, tablet } = useResponsiveLayout();
  return (
    <Overlay
      open
      title={title}
      onClose={onClose}
      placement={compact ? "fullscreen" : "right"}
      docked={!compact && !tablet}
      className="bg-white text-chrome-text"
    >
      {subtitle && <p className="mb-2 shrink-0 truncate text-xs">{subtitle}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </Overlay>
  );
}

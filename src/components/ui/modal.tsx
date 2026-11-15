import type { ReactNode } from "react";
import { Overlay } from "./overlay";
export interface ModalProps {
  open: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  className?: string;
}
export function Modal({
  open,
  title,
  description,
  children,
  footer,
  onClose,
  className,
}: ModalProps) {
  return (
    <Overlay open={open} title={title} onClose={onClose} className={className}>
      <div className="min-h-0 overflow-y-auto overscroll-contain break-words">
        {description && (
          <p className="mb-4 text-sm text-dash-muted">{description}</p>
        )}
        {children}
      </div>
      {footer && (
        <div className="mt-5 flex shrink-0 flex-wrap items-center justify-end gap-2">
          {footer}
        </div>
      )}
    </Overlay>
  );
}

import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "@/lib/utils";

type IconButtonVariant = "chrome" | "dark";

export interface IconButtonProps
  extends Omit<ComponentPropsWithoutRef<"button">, "aria-label"> {
  label: string;
  variant?: IconButtonVariant;
  children: ReactNode;
}

const VARIANTS: Record<IconButtonVariant, string> = {
  chrome:
    "text-chrome-muted hover:bg-chrome-hover hover:text-chrome-text focus-visible:ring-brand/40",
  dark: "text-dash-muted hover:bg-white/5 hover:text-dash-text focus-visible:ring-brand/50",
};

export function IconButton({
  label,
  variant = "chrome",
  className,
  children,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-md transition-colors outline-none disabled:pointer-events-none disabled:opacity-40 focus-visible:ring-2",
        VARIANTS[variant],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

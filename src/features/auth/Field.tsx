import type { ComponentPropsWithoutRef } from "react";

export function Field({
  label,
  ...props
}: { label: string } & ComponentPropsWithoutRef<"input">) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] font-medium text-dash-muted">
        {label}
      </span>
      <input
        className="h-10 w-full rounded-lg border border-dash-border bg-dash-bg/60 px-3 text-[13px] text-dash-text placeholder:text-dash-muted/60 outline-none transition-colors focus:border-brand/60 focus:ring-2 focus:ring-brand/20"
        {...props}
      />
    </label>
  );
}

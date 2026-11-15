import type { ReactNode } from "react";
import { BrandMark } from "@/components/BrandMark";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-dash-bg px-4 py-10">
      <div className="pointer-events-none absolute -top-56 left-1/2 size-[560px] -translate-x-1/2 rounded-full bg-brand/25 blur-[150px]" />
      <div className="pointer-events-none absolute -right-32 bottom-0 size-[360px] rounded-full bg-[#3b82f6]/10 blur-[130px]" />

      <div className="relative w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-strong text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]">
            <BrandMark className="size-5" />
          </span>
          <span className="text-[17px] font-semibold tracking-tight text-dash-text">
            Oxymind
          </span>
        </div>

        <div className="rounded-2xl border border-dash-border bg-dash-card/90 p-3 sm:p-6 shadow-[0_30px_90px_rgba(0,0,0,0.55)] backdrop-blur">
          <h1 className="text-xl font-semibold tracking-tight text-dash-text">
            {title}
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-dash-muted">
            {subtitle}
          </p>
          <div className="mt-6">{children}</div>
        </div>

        {footer ? <div className="mt-5">{footer}</div> : null}
      </div>
    </div>
  );
}

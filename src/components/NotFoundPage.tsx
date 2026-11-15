import { Link } from "react-router-dom";
import { BrandMark } from "@/components/BrandMark";

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-dash-bg px-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl border border-dash-border bg-dash-card text-brand">
        <BrandMark className="size-7" />
      </span>
      <div>
        <p className="text-[11px] font-semibold tracking-[0.2em] text-dash-muted uppercase">
          404
        </p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">
          This page is off the map
        </h1>
        <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-dash-muted">
          The page you are looking for does not exist or has moved somewhere
          else.
        </p>
      </div>
      <Link
        to="/"
        className="mt-1 inline-flex h-9 items-center justify-center rounded-lg bg-brand px-4 text-sm font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition-colors outline-none hover:bg-brand-strong focus-visible:ring-2 focus-visible:ring-brand/60"
      >
        Back to workspace
      </Link>
    </div>
  );
}

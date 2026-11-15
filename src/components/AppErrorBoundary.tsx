import { Component, type ErrorInfo, type ReactNode } from "react";
import { BrandMark } from "./BrandMark";

interface State {
  error: Error | null;
}

export class AppErrorBoundary extends Component<
  { children: ReactNode },
  State
> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Unhandled application error", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-dash-bg px-6 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl border border-dash-border bg-dash-card text-brand">
          <BrandMark className="size-7" />
        </span>
        <h1 className="text-lg font-semibold text-dash-text">
          Something went wrong
        </h1>
        <p className="max-w-md text-[13px] leading-relaxed text-dash-muted">
          An unexpected error interrupted the app. Your saved maps are safe.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex h-9 items-center rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-strong"
          >
            Reload
          </button>
          <a
            href="/"
            className="inline-flex h-9 items-center rounded-lg border border-dash-border px-4 text-sm font-medium text-dash-text hover:bg-white/5"
          >
            Back to workspace
          </a>
        </div>
      </div>
    );
  }
}

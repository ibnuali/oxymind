import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useMe } from "@/lib/queries";

export function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  const me = useMe();

  if (me.isLoading) {
    return <LoadingScreen />;
  }

  if (me.error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-dash-bg px-6 text-center">
        <h1 className="text-[15px] font-semibold text-dash-text">
          Could not load your session
        </h1>
        <p className="max-w-sm text-[12px] text-dash-muted">
          Check your connection and try again.
        </p>
        <button
          type="button"
          onClick={() => void me.refetch()}
          className="mt-1 rounded-lg bg-brand px-4 py-2 text-[12px] font-medium text-white hover:bg-brand-strong"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!me.data) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <>{children}</>;
}

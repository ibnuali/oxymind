import { BrandMark } from "@/components/BrandMark";

export function LoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-dash-bg">
      <div className="animate-oxy-float text-brand">
        <BrandMark className="h-14 w-14" />
      </div>
      <p className="text-sm tracking-[0.18em] text-dash-muted uppercase">
        Loading…
      </p>
    </div>
  );
}

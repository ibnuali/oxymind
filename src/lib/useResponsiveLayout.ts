import { useSyncExternalStore } from "react";
function useMedia(query: string) {
  const subscribe = (notify: () => void) => {
    const media = window.matchMedia?.(query);
    media?.addEventListener("change", notify);
    return () => media?.removeEventListener("change", notify);
  };
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  );
}
export function useResponsiveLayout() {
  const compact = useMedia("(max-width: 767px)");
  const belowDesktop = useMedia("(max-width: 1023px)");
  const coarsePointer = useMedia("(any-pointer: coarse)");
  return { compact, tablet: !compact && belowDesktop, coarsePointer };
}

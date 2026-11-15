import { useCallback, useMemo, useState } from "react";
import type { Size } from "@shared/layout";

export function useTopicSizes() {
  const [sizes, setSizes] = useState<Record<string, Size>>({});

  const registerSize = useCallback((id: string, next: Size) => {
    setSizes((previous) => {
      const current = previous[id];
      if (
        current &&
        Math.abs(current.w - next.w) < 0.5 &&
        Math.abs(current.h - next.h) < 0.5
      ) {
        return previous;
      }
      return { ...previous, [id]: next };
    });
  }, []);

  const sizeMap = useMemo(() => new Map(Object.entries(sizes)), [sizes]);

  return { registerSize, sizeMap };
}

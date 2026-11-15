import { useEffect, useRef } from "react";

export function useClickOutside<T extends HTMLElement>(
  onClose: () => void,
  active = true,
) {
  const ref = useRef<T>(null);
  const callbackRef = useRef(onClose);

  callbackRef.current = onClose;

  useEffect(() => {
    if (!active) return;

    const handlePointerDown = (event: PointerEvent) => {
      const element = ref.current;
      if (element && !element.contains(event.target as Node)) {
        callbackRef.current();
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    return () =>
      window.removeEventListener("pointerdown", handlePointerDown);
  }, [active]);

  return ref;
}

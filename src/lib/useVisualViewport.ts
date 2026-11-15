import { useEffect, useState } from "react";
function read() {
  const v = window.visualViewport;
  return {
    width: v?.width ?? window.innerWidth,
    height: v?.height ?? window.innerHeight,
    offsetTop: v?.offsetTop ?? 0,
    offsetLeft: v?.offsetLeft ?? 0,
  };
}
export function useVisualViewport() {
  const [viewport, setViewport] = useState(read);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          setViewport(read());
        });
    };
    const v = window.visualViewport;
    window.addEventListener("resize", update);
    v?.addEventListener("resize", update);
    v?.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      v?.removeEventListener("resize", update);
      v?.removeEventListener("scroll", update);
    };
  }, []);
  return viewport;
}

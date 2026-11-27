import { useEffect, useRef, useState } from "react";

/** Where the pointer is, relative to an element, as a unit-ish vector. */
export function usePointerLook<T extends HTMLElement>(start = { x: 0.6, y: 0.3 }) {
  const ref = useRef<T>(null);
  const [look, setLook] = useState(start);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const len = Math.max(1, Math.hypot(dx, dy));
      const k = Math.min(1, len / 240);
      setLook({ x: (dx / len) * k, y: (dy / len) * k });
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);
  return { ref, look };
}

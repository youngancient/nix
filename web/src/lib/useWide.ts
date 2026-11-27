import { useSyncExternalStore } from "react";

const QUERY = "(min-width: 960px)";

/** True on laptop-sized screens, where Nix shows two panes. Matches the CSS breakpoint. */
export function useWide(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(QUERY);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}

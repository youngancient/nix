import type { ReactNode } from "react";
import { usePack } from "../lib/pack";
import type { Pack } from "../types";
import { ErrorNote } from "./ErrorNote";

/** Shows loading or a retry until the city pack is ready, then renders the screen with it. */
export function PackGate({ children }: { children: (pack: Pack) => ReactNode }) {
  const { pack, error, retry } = usePack();
  if (error)
    return (
      <ErrorNote title="Nix didn't load" onRetry={retry}>{error}</ErrorNote>
    );
  if (!pack) return <p className="muted" aria-busy="true">Loading Nix…</p>;
  return <>{children(pack)}</>;
}

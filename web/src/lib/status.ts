import { useEffect, useState } from "react";
import { getStatus } from "../api";
import type { Status } from "../types";
import { ago } from "./time";

/** Watcher status, refreshed every minute. Null until loaded or if the server can't be reached. */
export function useStatus(): Status | null {
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => getStatus().then((s) => alive && setStatus(s)).catch(() => alive && setStatus(null));
    load();
    const t = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  return status;
}

/** One honest line about what Nix is doing. Never claims to watch when it isn't. */
export function statusLine(s: Status | null): { text: string; live: boolean } {
  if (!s) return { text: "Checking Nix's status…", live: false };
  if (!s.hasSearch) return { text: "Tell Nix what you want to start watching.", live: false };
  if (!s.sources) return { text: "No listing sources set up yet, so Nix isn't watching. Check links by hand for now.", live: false };
  if (!s.lastRun) return { text: "Waiting for Nix's first check.", live: false };
  const when = ago(s.lastRun.at);
  const failed = s.lastRun.failedSources ? ` ${s.lastRun.failedSources} source${s.lastRun.failedSources > 1 ? "s" : ""} failed.` : "";
  return { text: `Last checked ${when}.${failed}`, live: true };
}

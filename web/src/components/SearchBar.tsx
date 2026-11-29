import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getAlerts, getKept, keepSearch, saveSearch, setAlerts, unkeepSearch } from "../api";
import { areaName, bedLabel, formatRent, usePack } from "../lib/pack";
import type { KeptSearch, Pack, Search } from "../types";
import { useAuth } from "../lib/auth";
import { ConfirmDialog } from "./ConfirmDialog";
import "./SearchBar.css";

/** "Surulere · 2-bed · under ₦1.5m/yr" */
export function describeSearch(pack: Pack | null, s: Search): string {
  return [s.areas.map((a) => areaName(pack, a)).join(", "), bedLabel(pack, s.beds), `under ${formatRent(pack, s.budgetPerYear)}`].join(" · ");
}

const sameSearch = (a: Search, b: Search) =>
  a.city === b.city && a.beds === b.beds && a.budgetPerYear === b.budgetPerYear && [...a.areas].sort().join() === [...b.areas].sort().join();

const MAX_KEPT = 3;

/** What Nix is watching now, plus up to 3 kept searches to switch between in one tap. */
export function SearchBar() {
  const { pack, search, setSearch } = usePack();
  const [kept, setKept] = useState<KeptSearch[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    getKept().then(setKept).catch(() => {});
  }, []);
  if (!search) return null;

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try {
      await f();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const isKept = kept.some((k) => sameSearch(k.search, search));
  const others = kept.filter((k) => !sameSearch(k.search, search));

  return (
    <section className="searchbar" aria-label="What Nix is watching">
      <div className="searchbar-now">
        <p>
          <span className="searchbar-label">Watching</span> <strong>{describeSearch(pack, search)}</strong>
        </p>
        <div className="searchbar-actions">
          <Link to="/search" className="btn btn--small btn--quiet">Edit</Link>
          {others.length > 0 && (
            <SwitchMenu
              items={others}
              describe={(k) => describeSearch(pack, k.search)}
              busy={busy}
              onPick={(k) => run(async () => setSearch(await saveSearch(k.search)))}
              onForget={(k) => run(async () => setKept(await unkeepSearch(k.id)))}
            />
          )}
          {!isKept && (
            <button
              type="button"
              className="btn btn--small btn--quiet"
              disabled={busy || kept.length >= MAX_KEPT}
              title={kept.length >= MAX_KEPT ? `You can keep ${MAX_KEPT}. Remove one first.` : undefined}
              onClick={() => run(async () => setKept(await keepSearch()))}
            >
              Keep this search
            </button>
          )}
        </div>
      </div>
      <EmailLine />
      {!isKept && kept.length >= MAX_KEPT && <p className="small muted">You're keeping {MAX_KEPT} searches. Remove one with × to keep this one.</p>}
      {note && <p className="small">{note}</p>}
    </section>
  );
}

/** "Emailing you new finds · Turn off": a status line. Tapping it asks first, with what turning on or off means. */
function EmailLine() {
  const { auth } = useAuth();
  const { pack } = usePack();
  const email = auth.status === "signed_in" ? auth.email : null;
  const [on, setOn] = useState<boolean | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getAlerts().then((r) => setOn(r.on)).catch(() => setOn(null));
  }, []);
  if (on == null) return null;

  const flip = async () => {
    setBusy(true);
    setError(null);
    try {
      setOn((await setAlerts(!on)).on);
      setAsking(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="searchbar-email small">
        <span aria-hidden="true">✉</span> {on ? "Emailing you new finds" : "Email me new finds"}
        {" · "}
        <button type="button" className="searchbar-link" onClick={() => { setError(null); setAsking(true); }}>{on ? "Turn off" : "Turn on"}</button>
      </p>

      {on ? (
        <ConfirmDialog
          open={asking} tone="warn" busy={busy}
          title="Stop emailing new finds?"
          confirm="Turn off emails" cancel="Keep them on"
          onConfirm={flip} onCancel={() => setAsking(false)}
        >
          <p>Nix keeps watching, but you'll only see new places when you open Nix yourself.</p>
          <p>Good places{pack ? ` in ${pack.name}` : ""} can go within a day or two, so you may hear about them late.</p>
          {error && <p className="city-error">{error}</p>}
        </ConfirmDialog>
      ) : (
        <ConfirmDialog
          open={asking} busy={busy}
          title="Email you new finds?"
          confirm="Turn on emails" cancel="Not now"
          onConfirm={flip} onCancel={() => setAsking(false)}
        >
          <p>Nix will email{email ? <> <strong>{email}</strong></> : " you"} when it finds places that fit your search.</p>
          <ul>
            <li>Only places worth a look. Never ones Nix thinks are scams.</li>
            <li>At most one email every 12 hours, and never between 10pm and 7am.</li>
            <li>Every email has a link to stop them.</li>
          </ul>
          {error && <p className="city-error">{error}</p>}
        </ConfirmDialog>
      )}
    </>
  );
}

/**
 * "Switch search ▾": a small menu of kept searches. Each row switches to that search; × forgets it.
 * Opens below the button, closes on Escape, a click outside, or a pick, and gives focus back to the button.
 * Arrow keys move between rows.
 */
function SwitchMenu({ items, describe, busy, onPick, onForget }: {
  items: KeptSearch[]; describe: (k: KeptSearch) => string; busy: boolean;
  onPick: (k: KeptSearch) => void; onForget: (k: KeptSearch) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const close = (focusButton = true) => {
    setOpen(false);
    if (focusButton) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLButtonElement>(".switch-go")?.focus();
    const outside = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && close(false);
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const rows = [...(wrap.current?.querySelectorAll<HTMLButtonElement>(".switch-go") ?? [])];
      const at = rows.indexOf(document.activeElement as HTMLButtonElement);
      rows[(at + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]?.focus();
    }
  };

  return (
    <div className="switch-wrap" ref={wrap} onKeyDown={onKey}>
      <button ref={button} type="button" className="btn btn--small btn--quiet" aria-expanded={open} aria-haspopup="true" disabled={busy} onClick={() => setOpen((o) => !o)}>
        Switch search <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="switch-menu" role="group" aria-label="Kept searches">
          <p className="switch-head">Kept searches</p>
          <ul>
            {items.map((k) => (
              <li key={k.id}>
                <button type="button" className="switch-go" disabled={busy} onClick={() => { onPick(k); close(); }}>
                  {describe(k)}
                </button>
                <button type="button" className="switch-x" disabled={busy} aria-label={`Forget ${describe(k)}`} title="Forget this search" onClick={() => onForget(k)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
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
      {others.length > 0 && (
        <div className="searchbar-kept">
          <span className="searchbar-label">Switch to</span>
          <ul>
            {others.map((k) => (
              <li key={k.id} className="kept-chip">
                <button type="button" className="kept-go" disabled={busy} onClick={() => run(async () => setSearch(await saveSearch(k.search)))}>
                  {describeSearch(pack, k.search)}
                </button>
                <button type="button" className="kept-x" disabled={busy} aria-label={`Forget ${describeSearch(pack, k.search)}`} onClick={() => run(async () => setKept(await unkeepSearch(k.id)))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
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

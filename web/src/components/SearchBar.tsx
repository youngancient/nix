import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getKept, keepSearch, saveSearch, unkeepSearch } from "../api";
import { areaName, bedLabel, formatRent, usePack } from "../lib/pack";
import type { KeptSearch, Pack, Search } from "../types";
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
      {isKept && kept.length > 0 && <p className="small muted">Kept. Switch back to it any time.</p>}
      {!isKept && kept.length >= MAX_KEPT && <p className="small muted">You're keeping {MAX_KEPT} searches. Remove one with × to keep this one.</p>}
      {note && <p className="small">{note}</p>}
    </section>
  );
}

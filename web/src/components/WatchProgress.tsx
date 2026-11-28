import { useState } from "react";
import { Link } from "react-router-dom";
import { saveSearch } from "../api";
import { areaName, bedLabel, formatRent, usePack } from "../lib/pack";
import type { Hints, Progress, Search } from "../types";

function places(names: string[]): string {
  if (!names.length) return "your areas";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Live line while a watcher run is going: what Nix is doing right now, in plain words. */
export function WatchProgress({ progress }: { progress: Progress }) {
  const { pack } = usePack();
  const where = places(progress.areas.map((a) => areaName(pack, a)));
  if (progress.state === "done") {
    // Only fresh results: a stale "done" from hours ago isn't news.
    if (Date.now() - Date.parse(progress.at) > 10 * 60_000) return null;
    return (
      <div className="watch-progress watch-progress--done" role="status" aria-live="polite">
        <span className="watch-dot" aria-hidden="true" />
        <div>
          {progress.matched ? (
            <strong>Done. {progress.matched} listing{progress.matched === 1 ? "" : "s"} in {where} fit your search.</strong>
          ) : (
            <>
              <strong>
                {progress.seen
                  ? `Nix checked ${progress.seen} listing${progress.seen === 1 ? "" : "s"} in ${where}. None fit your search yet.`
                  : `No new listings in ${where} right now.`}
              </strong>
              <Suggestions hints={progress.hints} />
            </>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="watch-progress" role="status" aria-live="polite">
      <span className="watch-dot" aria-hidden="true" />
      <div>
        {progress.state === "looking" ? (
          <>
            <strong>Nix is looking in {where}…</strong>
            <p>Pulling the newest listings. This usually takes under a minute.</p>
          </>
        ) : (
          <>
            <strong>
              Found {progress.seen} listing{progress.seen === 1 ? "" : "s"}, {progress.matched} fit{progress.matched === 1 ? "s" : ""} your search.
            </strong>
            <p>Checking each one for scam signs. They'll drop in below as they're done.</p>
          </>
        )}
      </div>
    </div>
  );
}

/** Empty feed after a finished run: say what Nix checked and what to try, instead of a blank page. */
export function NothingFound({ seen, areas }: { seen: number; areas: string[] }) {
  const { pack } = usePack();
  const where = places(areas.map((a) => areaName(pack, a)));
  return (
    <>
      <h2>{seen ? `Nix checked ${seen} listing${seen === 1 ? "" : "s"} in ${where}. None fit yet.` : `No new listings in ${where} right now.`}</h2>
      <p>
        {seen
          ? "They were over your budget or the wrong size. Nix keeps watching and drops anything that fits right here."
          : "Nix keeps watching and drops anything that fits right here."}{" "}
        A slightly higher budget or a nearby area usually turns up more.
      </p>
      <div className="watch-actions">
        <Link to="/search" className="btn btn--small">Change my search</Link>
        <Link to="/check" className="btn btn--small btn--quiet">Check a link</Link>
      </div>
    </>
  );
}

/** Round a price up to a friendly step, so "raise to ₦2.5m" not "raise to ₦2,431,000". */
function friendly(n: number): number {
  const step = n >= 1_000_000 ? 100_000 : 50_000;
  return Math.ceil(n / step) * step;
}

/** One-tap fixes built from what Nix actually saw. Saving the new search starts a fresh run. */
function Suggestions({ hints }: { hints?: Hints }) {
  const { pack, search, setSearch } = usePack();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!search) return null;

  const apply = async (change: Partial<Search>) => {
    setBusy(true);
    setError(null);
    try {
      setSearch(await saveSearch({ ...search, ...change }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cheapest = hints?.cheapestAtSize;
  const size = hints?.sizesInBudget?.[0];
  const want = bedLabel(pack, search.beds).toLowerCase();
  const lines: string[] = [];
  if (cheapest) lines.push(`The cheapest ${want} Nix saw there is ${formatRent(pack, cheapest.price)}.`);
  if (size) lines.push(`For ${formatRent(pack, search.budgetPerYear)} there ${size.count === 1 ? "is" : "are"} ${size.count} ${bedLabel(pack, size.beds).toLowerCase()}${size.count === 1 ? "" : "s"} instead.`);
  if (!lines.length) lines.push(`Nothing close turned up either. Nix keeps watching, and a nearby area may have more.`);

  return (
    <>
      <p>{lines.join(" ")}</p>
      <div className="watch-actions">
        {cheapest && (
          <button type="button" className="btn btn--small" disabled={busy} onClick={() => apply({ budgetPerYear: friendly(cheapest.price) })}>
            Raise budget to {formatRent(pack, friendly(cheapest.price))}
          </button>
        )}
        {size && (
          <button type="button" className="btn btn--small btn--quiet" disabled={busy} onClick={() => apply({ beds: size.beds })}>
            Try a {bedLabel(pack, size.beds).toLowerCase()} instead
          </button>
        )}
        <Link to="/search" className="btn btn--small btn--quiet">Change my search</Link>
      </div>
      {error && <p className="small">{error}</p>}
    </>
  );
}

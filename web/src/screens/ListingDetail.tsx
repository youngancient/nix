import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getListing, getQuestions } from "../api";
import { Checklist } from "../components/Checklist";
import { CopyButton } from "../components/CopyButton";
import { PackGate } from "../components/PackGate";
import { Contact } from "../components/Contact";
import { SaveButton } from "../components/SaveButton";
import { Stamp } from "../components/Stamp";
import "../components/Stamp.css";
import { areaName, bedLabel, formatRent, sourceName } from "../lib/pack";
import { goodSigns, rankedReasons } from "../lib/signals";
import { RiskMeter } from "../components/RiskMeter";
import { ago } from "../lib/time";
import type { FeedItem, Pack } from "../types";
import "./ListingDetail.css";
import { ErrorNote } from "../components/ErrorNote";

/** Loads one listing by id. On phones it is the whole screen; on wide screens it fills the feed's detail pane. */
export function ListingDetail({ id: given, inPane = false, initial }: { id?: string; inPane?: boolean; initial?: FeedItem }) {
  const params = useParams();
  const id = given ?? params.id ?? "";
  // Show what the feed already has straight away, then refresh quietly (questions may have been drafted since).
  const [item, setItem] = useState<FeedItem | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    getListing(id)
      .then(setItem)
      .catch((e: Error) => {
        if (!initial) setError(e.message);
      });
  }, [id, initial]);

  if (error && !item)
    return (
      <ErrorNote title="This listing didn't load" actions={<Link to="/feed" className="btn btn--small">Back to the feed</Link>}>{error}</ErrorNote>
    );
  if (!item) return <p className="muted" aria-busy="true">Loading the listing…</p>;
  return <PackGate>{(pack) => <Verdict item={item} pack={pack} showBack={!inPane} />}</PackGate>;
}

/** The full read on one listing. Also used by Check a link to show a fresh verdict. */
export function Verdict({ item, pack, showBack = true }: { item: FeedItem; pack: Pack; showBack?: boolean }) {
  const { listing: l, verdict: v } = item;
  const signals = v.signals ?? [];
  const ranked = rankedReasons(v);
  const clean = goodSigns(signals);
  // Shared by Contact (WhatsApp message) and Questions (drafting), and by Save (contacting saves it).
  const [qs, setQs] = useState<string[] | null>(v.questions?.length ? v.questions : null);
  const [saved, setSavedHere] = useState(!!item.saved);
  // A fresher copy of the listing arrived (the detail view re-fetches): take its saved mark and questions.
  useEffect(() => {
    setSavedHere(!!item.saved);
    if (v.questions?.length) setQs(v.questions);
  }, [item, v.questions]);

  return (
    <article className="stack-lg">
      {showBack && <Link to="/feed" className="small">Back to the feed</Link>}

      <header className="verdict-head">
        <div className="verdict-marks">
          <Stamp label={v.label} size="lg" />
          <SaveButton id={l.id} saved={saved} onChange={setSavedHere} big />
        </div>
        <h1 className="verdict-title">{l.title || "Untitled listing"}</h1>
        <p className="verdict-facts">
          <span className="verdict-price">{formatRent(pack, l.pricePerYear)}</span>
          <span>{bedLabel(pack, l.beds)} in {areaName(pack, l.area)}</span>
        </p>
        <p className="muted">
          From {sourceName(pack, l.source)}{item.checkedAt && `, checked ${ago(item.checkedAt)}`}.{" "}
          {l.url && <a href={l.url} target="_blank" rel="noopener noreferrer nofollow">Open the original listing</a>}
        </p>
        <RiskMeter probability={v.probability} />
      </header>

      {v.ping && <p className="speech">{v.ping}</p>}

      <section className="stack" aria-labelledby="signs">
        <h2 id="signs">{ranked.some((r) => r.strength === "strong") ? "Scam signs found" : ranked.length ? "Things to be careful about" : "Scam signs found"}</h2>
        {ranked.length ? (
          <ul className="flag-list">
            {ranked.map((r) => (
              <li key={r.text}>
                <span aria-hidden className={`mark mark--${r.strength === "strong" ? "bad" : "caution"}`}>{r.strength === "strong" ? "✕" : "!"}</span>
                <span><span className="visually-hidden">{r.strength === "strong" ? "Strong sign: " : "Caution: "}</span>{r.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>None found. That's a good start, not a guarantee: see it in person before you pay anything.</p>
        )}
        {clean.length > 0 && (
          <details className="clean">
            <summary>What came back clean ({clean.length})</summary>
            <ul className="flag-list">
              {clean.map((c) => <li key={c}><span aria-hidden className="mark mark--good">✓</span>{c}</li>)}
            </ul>
          </details>
        )}
      </section>

      <Contact listing={l} verdict={v} source={sourceName(pack, l.source)} questions={qs} saved={saved} onSaved={setSavedHere} />

      <section className="sheet stack" aria-labelledby="confirm">
        <h2 id="confirm">Confirm before you pay</h2>
        <Checklist items={pack.firstTimer.viewing} storageKey={`confirm:${l.id}`} />
        <p className="small muted">Normal in {pack.name}: {pack.norms.slice(0, 2).join(" ")}</p>
      </section>

      <Questions id={l.id} qs={qs} setQs={setQs} />

      <p className="small muted">Nix gives a risk read with reasons, not a guarantee.</p>
    </article>
  );
}

function Questions({ id, qs, setQs }: { id: string; qs: string[] | null; setQs: (q: string[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function draft() {
    setBusy(true);
    setError(null);
    try {
      setQs((await getQuestions(id)).questions);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack" aria-labelledby="qs">
      <div className="qs-head">
        <h2 id="qs">Ask the landlord</h2>
        {qs && <CopyButton text={qs.join("\n")} label="Copy all" />}
      </div>
      {qs ? (
        <ol className="q-list">
          {qs.map((q) => (
            <li key={q}>
              <p>{q}</p>
              <CopyButton text={q} />
            </li>
          ))}
        </ol>
      ) : (
        <div className="stack">
          <p>Nix can draft a few questions to send before you visit or pay, aimed at what it found.</p>
          <button className="btn btn--quiet" onClick={draft} disabled={busy}>{busy ? "Drafting…" : "Draft questions"}</button>
        </div>
      )}
      {error && <ErrorNote compact title="Couldn't draft the questions">{error}</ErrorNote>}
    </section>
  );
}

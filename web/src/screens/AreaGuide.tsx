import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getAreaGuide } from "../api";
import { Checklist } from "../components/Checklist";
import { PackGate } from "../components/PackGate";
import { areaName, usePack } from "../lib/pack";
import type { AreaGuide as Guide, AreaTip, Pack } from "../types";
import "./AreaGuide.css";
import { ErrorNote } from "../components/ErrorNote";

const TOPIC_WORDS: Record<Guide["sections"][number]["topic"], string> = {
  getting_around: "Getting around",
  daily_life: "Power, water and daily life",
  safety: "Safety",
  money: "Usual costs",
};
const CONFIDENCE_WORDS = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" } as const;

export function AreaGuide() {
  return <PackGate>{(pack) => <Areas pack={pack} />}</PackGate>;
}

function Areas({ pack }: { pack: Pack }) {
  const { search } = usePack();
  const { slug } = useParams();
  const navigate = useNavigate();
  const mine = search?.city === pack.id ? search.areas : [];
  const options = [...new Set([...mine, ...pack.areas.map((a) => a.slug)])];
  const active = slug ?? mine[0] ?? null;
  const firstTimer = search?.firstTimer ?? false;

  return (
    <div className="split split--area">
      <div className="split-lead stack-lg">
      <header className="page-head">
        <h1>Know the area</h1>
        <p>What living there is like, before you move. Every fact shows where it came from.</p>
      </header>

      <div className="field">
        <span className="field-label" id="area-pick">{mine.length ? "Your areas first" : "Pick an area"}</span>
        <div className="chips area-chips" role="group" aria-labelledby="area-pick">
          {options.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={s === active} onClick={() => navigate(`/area/${s}`)}>
              {areaName(pack, s)}
            </button>
          ))}
        </div>
      </div>

      <section className="sheet stack" aria-labelledby="norms">
        <h2 id="norms">How renting works in {pack.name}</h2>
        <p className="small muted">Nix's rules of thumb for the city, not sourced facts.</p>
        <ul className="norm-list">{pack.norms.map((n) => <li key={n}>{n}</li>)}</ul>
      </section>
      </div>

      <div className="split-main stack-lg">
      {active ? <GuideFor key={active} slug={active} pack={pack} /> : <p className="muted">Pick an area to see its guide.</p>}

      <FirstTimer pack={pack} open={firstTimer} />

      <p className="small muted">This is a guide, not legal or financial advice.</p>
      </div>
    </div>
  );
}

function GuideFor({ slug, pack }: { slug: string; pack: Pack }) {
  const [guide, setGuide] = useState<Guide | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError(null);
    getAreaGuide(slug).then(setGuide).catch((e: Error) => setError(e.message));
  }, [slug, attempt]);

  const name = areaName(pack, slug);
  if (error)
    return (
      <ErrorNote title={`The ${name} guide didn't load`} onRetry={() => setAttempt((a) => a + 1)}>{error}</ErrorNote>
    );
  if (guide === undefined) return <p className="muted" aria-busy="true">Loading {name}…</p>;
  if (guide === null)
    return (
      <div className="empty">
        <h2>No guide for {name} yet.</h2>
        <p>Nix only shows tips it can back with a source, so this stays empty until it has researched {name}. Add {name} to your search and Nix looks it up.</p>
        <Link to="/search" className="btn btn--small btn--quiet">Edit my search</Link>
      </div>
    );

  return (
    <section className="stack-lg" aria-labelledby="guide-title">
      <div>
        <h2 id="guide-title" className="guide-title">{guide.name}</h2>
        <p className="small muted">Updated {new Date(guide.refreshedAt).toLocaleDateString(pack.locale, { day: "numeric", month: "short", year: "numeric" })}</p>
      </div>
      {guide.sections.map((sec) => (
        <div key={sec.topic} className="stack">
          <h3>{TOPIC_WORDS[sec.topic]}</h3>
          {sec.tips.length ? (
            <ul className="tip-list">{sec.tips.map((t, i) => <Tip key={i} tip={t} />)}</ul>
          ) : (
            <p className="muted">Nix couldn't find a source for this yet, so it isn't guessing.</p>
          )}
        </div>
      ))}
    </section>
  );
}

function Tip({ tip }: { tip: AreaTip }) {
  const isFact = tip.kind === "fact" && tip.source;
  return (
    <li className={`tip tip--${isFact ? "fact" : "read"}`}>
      <p>{tip.text}</p>
      <p className="tip-meta small">
        {isFact ? (
          <span>Source: <a href={tip.source!.url} target="_blank" rel="noopener noreferrer nofollow">{tip.source!.title}</a></span>
        ) : (
          <span>Nix's read, not a sourced fact</span>
        )}
        <span className="tip-conf">{CONFIDENCE_WORDS[tip.confidence]}</span>
      </p>
    </li>
  );
}

function FirstTimer({ pack, open }: { pack: Pack; open: boolean }) {
  const lists = [
    { id: "viewing", title: "At the viewing", items: pack.firstTimer.viewing },
    { id: "agreement", title: "Before you sign", items: pack.firstTimer.agreement },
    { id: "move-in", title: "On move-in day", items: pack.firstTimer.moveIn },
  ];
  return (
    <details className="coach" open={open}>
      <summary><h2>First time renting?</h2><span className="small">Checklists for {pack.name}</span></summary>
      <div className="stack-lg coach-body">
        {lists.map((l) => (
          <div key={l.id} className="stack">
            <h3>{l.title}</h3>
            <Checklist items={l.items} storageKey={`${pack.id}:${l.id}`} />
          </div>
        ))}
      </div>
    </details>
  );
}

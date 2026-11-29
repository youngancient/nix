import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { parseSearch, saveSearch } from "../api";
import { PackGate } from "../components/PackGate";
import { areaName, compactMoney, usePack } from "../lib/pack";
import type { Pack, Search, UnknownPlace } from "../types";
import { Mascot } from "../components/Mascot";
import { usePointerLook } from "../lib/usePointerLook";
import "./TellNix.css";
import { ErrorNote } from "../components/ErrorNote";

export function TellNix() {
  return <PackGate>{(pack) => <SearchForm key={pack.id} pack={pack} />}</PackGate>;
}

type Draft = { areas: string[]; budgetPerYear: number | null; beds: number | null; mustHaves: string[]; firstTimer: boolean };

const MISSING_WORDS = { areas: "which area", budget: "your budget", beds: "how many bedrooms" } as const;

function SearchForm({ pack }: { pack: Pack }) {
  const { ref: owl, look } = usePointerLook<HTMLDivElement>({ x: 0, y: 0 });
  const { search, setSearch, packs, setCity } = usePack();
  const perYear = pack.rentPeriod === "month" ? 12 : 1;
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<Draft>(() => fromSearch(search?.city === pack.id ? search : null));
  const [unknown, setUnknown] = useState<UnknownPlace[]>([]);
  const [readback, setReadback] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => setSaved(false), [draft]);

  const missing = [
    !draft.areas.length && "areas",
    draft.budgetPerYear == null && "budget",
    draft.beds == null && "beds",
  ].filter(Boolean) as (keyof typeof MISSING_WORDS)[];

  async function read() {
    setReading(true);
    setReadError(null);
    try {
      const r = await parseSearch(text, pack.id);
      const places = r.unknownPlaces ?? [];
      setUnknown(places);
      setDraft((d) => ({
        // Named only places Nix can't cover (e.g. China): clear the old areas so saving can't keep them by accident.
        areas: r.search.areas?.length ? r.search.areas : places.length ? [] : d.areas,
        budgetPerYear: r.search.budgetPerYear ?? d.budgetPerYear,
        beds: r.search.beds ?? d.beds,
        mustHaves: r.search.mustHaves?.length ? r.search.mustHaves : d.mustHaves,
        firstTimer: r.search.firstTimer ?? d.firstTimer,
      }));
      setReadback(r.readback || null);
    } catch (e) {
      setReadError((e as Error).message);
    } finally {
      setReading(false);
    }
  }

  async function save() {
    if (missing.length) return;
    setSaving(true);
    setSaveError(null);
    try {
      const w: Search = { city: pack.id, areas: draft.areas, budgetPerYear: draft.budgetPerYear!, beds: draft.beds!, mustHaves: draft.mustHaves, firstTimer: draft.firstTimer };
      setSearch(await saveSearch(w));
      setSaved(true);
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const areaOptions = pack.areas.map((a) => a.slug);
  const pickHint = draft.areas.length ? "" : ` Pick a ${pack.name} area below.`;
  const mustOptions = [...new Set([...pack.mustHaves, ...draft.mustHaves])];

  return (
    <div className="split">
      <div className="split-lead stack-lg">
      <header className="page-head search-head">
        <div ref={owl} className="search-mascot"><Mascot size={112} look={look} /></div>
        <h1>What are we looking for?</h1>
        <p>Say it the way you'd text a friend. Nix fills in the options, then asks only for what's missing.</p>
      </header>

      {packs.length > 1 && (
        <div className="field">
          <span className="field-label" id="city-label">City</span>
          <div className="chips" role="group" aria-labelledby="city-label">
            {packs.map((p) => (
              <button key={p.id} type="button" className="chip" aria-pressed={p.id === pack.id} onClick={() => setCity(p.id)}>{p.name}</button>
            ))}
          </div>
        </div>
      )}

      <form
        className="search-box"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) read();
        }}
      >
        <label htmlFor="search" className="visually-hidden">What you're looking for, in plain words</label>
        <textarea id="search" className="textarea" rows={4} maxLength={1000} placeholder={pack.searchExample} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" disabled={!text.trim() || reading}>{reading ? "Reading…" : "Fill in the options"}</button>
      </form>

      <div aria-live="polite" className="stack">
        {unknown.length > 0 ? (
          // One reply, written here rather than by Claude, when a place isn't covered: otherwise Claude's readback
          // and the "can't search there" note say the same thing twice.
          <div className="speech stack">
            {unknown.map((u) => {
              const name = u.name.replace(/\b\w/g, (c) => c.toUpperCase());
              if (u.outside) return <p key={u.name}>Nix only covers {pack.name} for now, so it can't search in {name}.{pickHint}</p>;
              return (
                <div key={u.name} className="stack">
                  <p>{name} isn't on Nix's {pack.name} list yet.{u.nearest.length ? " Closest:" : pickHint}</p>
                  {u.nearest.length > 0 && (
                    <div className="chips">
                      {u.nearest.map((slug) => (
                        <button key={slug} type="button" className="chip" aria-pressed={draft.areas.includes(slug)} onClick={() => setDraft({ ...draft, areas: toggle(draft.areas, slug) })}>
                          {areaName(pack, slug)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          readback && <p className="speech">{readback}</p>
        )}
        {readError && <ErrorNote compact title="Nix couldn't read that">{readError}</ErrorNote>}
      </div>

      </div>

      <div className="split-main stack-lg">
      <section className="sheet stack-lg" aria-label="Your search">
        <ChipGroup label="Areas" hint="Pick as many as you like.">
          {areaOptions.map((slug) => (
            <button key={slug} type="button" className="chip" aria-pressed={draft.areas.includes(slug)} onClick={() => setDraft({ ...draft, areas: toggle(draft.areas, slug) })}>
              {areaName(pack, slug)}
            </button>
          ))}
        </ChipGroup>

        <ChipGroup label="Size">
          {pack.bedOptions.map((b) => (
            <button key={b.beds} type="button" className="chip" aria-pressed={draft.beds === b.beds} onClick={() => setDraft({ ...draft, beds: b.beds })}>{b.label}</button>
          ))}
        </ChipGroup>

        <ChipGroup label={`Budget, per ${pack.rentPeriod}`} hint="The most you'd pay in rent.">
          {budgetOptions(pack, draft.budgetPerYear).map((amount) => (
            <button key={amount} type="button" className="chip" aria-pressed={draft.budgetPerYear === amount * perYear} onClick={() => setDraft({ ...draft, budgetPerYear: amount * perYear })}>
              Up to {compactMoney(pack, amount)}
            </button>
          ))}
        </ChipGroup>

        <ChipGroup label="Must-haves" hint="Optional. Nix weighs these when it pings you.">
          {mustOptions.map((m) => (
            <button key={m} type="button" className="chip" aria-pressed={draft.mustHaves.includes(m)} onClick={() => setDraft({ ...draft, mustHaves: toggle(draft.mustHaves, m) })}>{m}</button>
          ))}
        </ChipGroup>

        <div className="switch-row">
          <div>
            <span className="field-label" id="ft-label">First time renting?</span>
            <p className="field-hint">Nix adds what's normal to pay here, and checklists for the viewing and move-in.</p>
          </div>
          <button type="button" role="switch" className="switch" aria-checked={draft.firstTimer} aria-labelledby="ft-label" onClick={() => setDraft({ ...draft, firstTimer: !draft.firstTimer })} />
        </div>
      </section>

      <div className="stack search-save" aria-live="polite">
        {missing.length > 0 && (
          <p className="muted">Still need {joinWords(missing.map((m) => MISSING_WORDS[m]))}.</p>
        )}
        {saveError && <ErrorNote compact title="Your search didn't save">{saveError}</ErrorNote>}
        {saved ? (
          <div className="note note--ok stack">
            <p><strong>Nix is on it.</strong>It checks new listings while you're away and only pings you for real ones.</p>
            <Link to="/feed" className="btn btn--quiet btn--small">See the feed</Link>
          </div>
        ) : (
          <button className="btn btn--block" onClick={save} disabled={missing.length > 0 || saving}>
            {saving ? "Saving…" : search ? "Update my search" : "Start watching"}
          </button>
        )}
      </div>
      </div>
    </div>
  );
}

function ChipGroup({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const id = `g-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="field">
      <div>
        <span className="field-label" id={id}>{label}</span>
        {hint && <p className="field-hint">{hint}</p>}
      </div>
      <div className="chips" role="group" aria-labelledby={id}>{children}</div>
    </div>
  );
}

function fromSearch(w: Search | null): Draft {
  return w
    ? { areas: w.areas, budgetPerYear: w.budgetPerYear, beds: w.beds, mustHaves: w.mustHaves, firstTimer: w.firstTimer }
    : { areas: [], budgetPerYear: null, beds: null, mustHaves: [], firstTimer: false };
}

/** The pack's presets, plus whatever Nix heard if it isn't one of them. */
function budgetOptions(pack: Pack, perYearValue: number | null): number[] {
  const div = pack.rentPeriod === "month" ? 12 : 1;
  const opts = [...pack.budgetPresets];
  if (perYearValue != null && !opts.includes(perYearValue / div)) opts.push(perYearValue / div);
  return opts.sort((a, b) => a - b);
}

function joinWords(w: string[]) {
  return w.length < 2 ? w.join("") : `${w.slice(0, -1).join(", ")} and ${w.at(-1)}`;
}

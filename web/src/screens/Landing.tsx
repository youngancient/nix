import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Logo } from "../components/Logo";
import { usePointerLook } from "../lib/usePointerLook";
import { Mascot } from "../components/Mascot";
import { Stamp } from "../components/Stamp";
import "../components/Stamp.css";
import type { Label } from "../types";
import "./Landing.css";

/** Example listings for the hero demo. Illustrative, and labelled as such on the page. */
const DEMO: { title: string; where: string; price: string; label: Label; why: string }[] = [
  { title: "Spacious 2-bed, owner abroad", where: "2-bed in Yaba", price: "₦450K/yr", label: "nixed", why: "Wants a deposit before any viewing." },
  { title: "Mini flat by the Unilag gate", where: "1-bed in Akoka", price: "₦1.1M/yr", label: "worth_a_look", why: "Price fits the street. Number isn't on other listings." },
  { title: "Self-contain, fresh paint", where: "Self-contain in Surulere", price: "₦700K/yr", label: "caution", why: "Inspection fee up front. Confirm it exists first." },
  { title: "Luxury 3-bed, pay today", where: "3-bed in Lekki", price: "₦900K/yr", label: "nixed", why: "Same photos on 3 sites, 3 different numbers." },
  { title: "1-bed with prepaid meter", where: "1-bed in Yaba", price: "₦1.3M/yr", label: "worth_a_look", why: "Real photos, fair price, landlord answers questions." },
];

const STEP_MS = 2600;
const CHECK_MS = 1100;

const SCAMS = [
  "Money before you've seen it",
  "An inspection fee for a flat that doesn't exist",
  "Same photos, different phone numbers",
  "A price way below the rest of the street",
  "The owner is 'abroad', so pay today",
  "Agents reposting at a markup",
];

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** The owl's eye beside "Watching listings": the pupil follows the cursor. */
function DemoEye() {
  const { ref, look } = usePointerLook<HTMLSpanElement>({ x: 0, y: 0 });
  return (
    <span className="demo-eye" ref={ref} aria-hidden>
      <span style={{ transform: `translate(${look.x * 3}px, ${look.y * 3}px)` }} />
    </span>
  );
}


/** Pupils follow the pointer: Nix is watching. */
function WatchingMascot({ size, className = "watcher" }: { size: number; className?: string }) {
  const { ref, look } = usePointerLook<HTMLSpanElement>();
  return (
    <span ref={ref} className={className} aria-hidden>
      <Mascot size={size} look={look} />
    </span>
  );
}

/** The hero: listings arrive, Nix checks each one, and pings only for the good ones. */
function LiveDemo() {
  const reduced = useReducedMotion();
  const [count, setCount] = useState(3);
  const [checked, setChecked] = useState(reduced);
  // The board opens mid-shift: two listings already checked, the third under the magnifier.
  const [tally, setTally] = useState({ checked: reduced ? 3 : 2, nixed: 1 });

  useEffect(() => {
    if (reduced) return;
    let stop = false;
    let t1: number, t2: number;
    let paused: number | null = null; // the step to play when the tab is visible again
    const run = (n: number) => {
      setCount(n);
      setChecked(false);
      t1 = window.setTimeout(() => {
        if (stop) return;
        setChecked(true);
        const item = DEMO[(n - 1) % DEMO.length];
        setTally((t) => ({ checked: t.checked + 1, nixed: t.nixed + (item.label === "nixed" ? 1 : 0) }));
      }, CHECK_MS);
      // A hidden tab pauses the loop; it picks up again when the tab is visible (below).
      t2 = window.setTimeout(() => {
        if (stop) return;
        if (document.hidden) paused = n + 1;
        else run(n + 1);
      }, STEP_MS);
    };
    const onVisible = () => {
      if (document.hidden || paused == null || stop) return;
      const n = paused;
      paused = null;
      run(n);
    };
    document.addEventListener("visibilitychange", onVisible);
    run(3);
    return () => {
      stop = true;
      document.removeEventListener("visibilitychange", onVisible);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [reduced]);

  const shown = Array.from({ length: Math.min(3, count) }, (_, i) => {
    const n = count - i;
    return { n, item: DEMO[(n - 1) % DEMO.length], live: i === 0 };
  });
  const newest = shown[0];
  const ping = newest && newest.item.label === "worth_a_look" && (checked || reduced);

  return (
    <div className="demo" aria-label="Example of Nix checking listings">
      <div className="demo-head">
        <span className="demo-live"><DemoEye />Watching listings</span>
        <span className="demo-tally"><b>{tally.checked}</b> checked <b>{tally.nixed}</b> nixed</span>
      </div>

      <ol className="demo-stack">
        {shown.map(({ n, item, live }) => {
          const done = !live || checked;
          return (
            <li key={n} className={`demo-card demo-card--${done ? item.label : "checking"}${live ? " demo-card--new" : ""}`}>
              <div className="demo-card-top">
                <span className="demo-where">{item.where}</span>
                {done ? <Stamp label={item.label} /> : <span className="demo-checking">Checking…</span>}
              </div>
              <p className="demo-title">{item.title}</p>
              <p className="demo-price">{item.price}</p>
              <p className="demo-why">{done ? item.why : "Price, wording, photos, phone number…"}</p>
              {!done && <span className="demo-scan" aria-hidden />}
            </li>
          );
        })}
      </ol>

      {ping && (
        <div className="demo-ping" key={newest.n} role="status">
          <Mascot size={36} mood="happy" />
          <div>
            <p className="demo-ping-who">Nix</p>
            <p>Found one worth seeing: {newest.item.title}, {newest.item.price}. Don't pay before you view it.</p>
          </div>
        </div>
      )}
      <p className="demo-note">Example listings</p>
    </div>
  );
}

export function Landing() {
  return (
    <div className="landing">
      <header className="l-nav">
        <Link to="/" aria-label="Nix home"><Logo height={44} /></Link>
        <Link to="/search" className="btn btn--small">Open Nix</Link>
      </header>

      <section className="l-hero">
        <div className="l-hero-copy">
          <h1>
            Nix checks it first. <WatchingMascot size={96} className="watcher watcher--inline" />
          </h1>
          <p className="l-lede">
            A personal agent that watches rental listings day and night, catches the scams, and pings you only when a place is real and worth seeing.
          </p>
          <div className="l-ctas">
            <Link to="/search" className="btn">Tell Nix what you want</Link>
            <Link to="/check" className="btn btn--quiet">Check a link now</Link>
          </div>
          <p className="l-where">Live in Lagos. More cities next.</p>
        </div>
        <LiveDemo />
      </section>

      <section className="l-steps" aria-labelledby="how">
        <h2 id="how">You say it once. Nix does the refreshing.</h2>
        <ol>
          <li>
            <h3>Tell it once</h3>
            <p>Area, budget, must-haves, in plain words. No filters on five different sites.</p>
          </li>
          <li>
            <h3>It keeps watching</h3>
            <p>New listings get checked as they appear, even at 3am while you're asleep.</p>
          </li>
          <li>
            <h3>You get one ping</h3>
            <p>Only for places that pass, with the reason and the questions to ask the landlord.</p>
          </li>
        </ol>
      </section>

      <section className="l-scams" aria-labelledby="tricks">
        <div className="l-scams-head">
          <h2 id="tricks">The tricks it knows by heart</h2>
          <p className="muted">Every verdict comes with the reason, so you learn the signs too.</p>
        </div>
        <ul className="l-scam-list">
          {SCAMS.map((s) => (
            <li key={s}><span className="mark mark--bad" aria-hidden>✕</span>{s}</li>
          ))}
        </ul>
      </section>

      <section className="l-cta">
        <WatchingMascot size={88} />
        <div className="l-cta-copy">
          <h2>Stop refreshing five apps.</h2>
          <p>Tell Nix what you're after and let it do the watching.</p>
        </div>
        <Link to="/search" className="btn">Start with Nix</Link>
      </section>

      <Footer />
    </div>
  );
}

const PROMISES = [
  "Never pays anyone for you",
  "Never messages anyone for you",
  "A risk read with reasons, never a guarantee",
];

function Footer() {
  const { ref, look } = usePointerLook<HTMLDivElement>({ x: 0, y: 0 });
  return (
    <footer className="l-foot">
      <div className="l-foot-top">
        <div className="l-foot-brand">
          <Logo height={40} tagline />
          <p className="muted">A personal agent for young, confused renters.</p>
        </div>
        <nav className="l-foot-nav" aria-label="Open Nix">
          <Link to="/search">Tell Nix</Link>
          <Link to="/feed">Feed</Link>
          <Link to="/check">Check a link</Link>
          <Link to="/area">Areas</Link>
        </nav>
      </div>

      <div className="l-promises">
        <h2>Nix's promises</h2>
        <ul>
          {PROMISES.map((p) => (
            <li key={p}><span className="mark mark--good" aria-hidden>✓</span>{p}</li>
          ))}
        </ul>
      </div>

      <p className="l-foot-meta small muted">Built on Fly.io Sprites for Hacksgiving 2026. Area tips are a guide, not legal or financial advice.</p>

      <div className="l-giant" ref={ref} aria-hidden>
        <Logo height={300} look={look} />
      </div>
    </footer>
  );
}

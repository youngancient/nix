import { useState } from "react";
import { setSaved } from "../api";
import { rankedReasons } from "../lib/signals";
import type { Listing, Verdict } from "../types";
import "./Contact.css";

/** "+2348031234567" → "+234 803 123 4567"-ish: readable, without assuming one country's grouping. */
function pretty(e164: string): string {
  const d = e164.replace(/^\+/, "");
  return "+" + d.replace(/^(\d{1,3})(\d{3})(\d{3})(\d+)$/, "$1 $2 $3 $4");
}

/** The first message, ready to send: which listing, is it still there, and Nix's questions if drafted. */
function firstMessage(l: Listing, questions: string[] | null): string {
  const lines = [`Hi, I saw your listing "${l.title}"${l.url ? ` (${l.url})` : ""}. Is it still available?`];
  if (questions?.length) lines.push("", "A few questions first:", ...questions.map((q, i) => `${i + 1}. ${q}`));
  lines.push("", "I'd like to view it in person before paying anything.");
  return lines.join("\n");
}

/**
 * Call or WhatsApp the agent. On a nixed listing the buttons sit behind a warning with Nix's top reasons:
 * hiding them wouldn't stop anyone (the number is on the site), but the warning lands at the moment it matters.
 * Reaching out saves the listing, since it's clearly one they care about.
 */
export function Contact({ listing: l, verdict: v, source, questions, saved, onSaved }: {
  listing: Listing; verdict: Verdict; source: string; questions: string[] | null; saved: boolean; onSaved: (on: boolean) => void;
}) {
  const [unlocked, setUnlocked] = useState(v.label !== "nixed");
  const phones = l.phones?.length ? l.phones : l.phone ? [l.phone] : [];
  const wa = l.whatsapp ?? null;
  const agent = l.agent;

  const reached = () => {
    if (saved) return;
    onSaved(true);
    setSaved(l.id, true).catch(() => onSaved(false));
  };

  if (!phones.length && !wa)
    return (
      <section className="stack" aria-labelledby="contact">
        <h2 id="contact">Contact</h2>
        <p>No number on this listing. {l.url && <>Reach them through <a href={l.url} target="_blank" rel="noopener noreferrer nofollow">the original listing</a>.</>}</p>
      </section>
    );

  return (
    <section className="stack" aria-labelledby="contact">
      <h2 id="contact">Contact {agent ? agent.name : "the agent"}</h2>
      {agent?.since && <p className="small muted">On {source} since {agent.since}.</p>}

      {!unlocked ? (
        <div className="contact-warn" role="alert">
          <strong>Nix thinks this is likely a scam.</strong>
          <ul>
            {rankedReasons(v).slice(0, 2).map((r) => <li key={r.text}>{r.text}</li>)}
          </ul>
          <p>If you contact them anyway, don't send any money before you've seen the place and the papers.</p>
          <button type="button" className="btn btn--small btn--quiet" onClick={() => setUnlocked(true)}>Show contact anyway</button>
        </div>
      ) : (
        <>
          <div className="contact-actions">
            {wa && (
              <a className="btn" href={`https://wa.me/${wa.replace(/\D/g, "")}?text=${encodeURIComponent(firstMessage(l, questions))}`} target="_blank" rel="noopener noreferrer" onClick={reached}>
                WhatsApp
              </a>
            )}
            {phones.map((p) => (
              <a key={p} className="btn btn--quiet" href={`tel:${p}`} onClick={reached}>Call {pretty(p)}</a>
            ))}
          </div>
          <p className="small muted">
            {questions?.length ? "WhatsApp opens with your questions typed in." : "WhatsApp opens with a first message typed in. Draft questions below to add them."}
            {" "}Pay nothing before you've viewed it.
          </p>
        </>
      )}
    </section>
  );
}

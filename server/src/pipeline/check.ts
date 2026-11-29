import { db } from "../db.js";
import { judge, QUESTIONS, type JevAnswers } from "../connectors/jev.js";
import type { CityPack } from "../packs/index.js";
import type { Label, Listing, Signal, Verdict } from "../types.js";
import { copycatCheck } from "./copycat.js";
import { profileSignals } from "./profile.js";
import { runRules } from "./rules.js";

const NIXED_AT = 0.7;
const WORTH_A_LOOK_BELOW = 0.3;
/** A Noul above this reads as "yes" and its reason is shown to the user. */
const YES_AT = 0.7;

/** Trust signals can take at most this share off the risk. */
const MAX_TRUST_DISCOUNT = 0.35;
/** A flagged red flag at or above this weight (or a Jev "yes") switches trust off entirely. */
const STRONG = 0.5;

/**
 * Combine evidence with a noisy-OR: each Jev answer contributes weight × probability, each
 * flagged red flag contributes its weight. One strong sign is enough to push a listing up;
 * several weak ones add up. Then trust signals (an agent on the site for years, a paid listing)
 * take a capped share off — unless something strong is flagged, so they can't rescue a scam.
 */
export function combine(answers: JevAnswers, signals: Signal[]): number {
  const red = signals.filter((s) => s.flag && !s.trust);
  const parts = [...Object.entries(answers).map(([id, p]) => QUESTIONS[id].weight * p), ...red.map((s) => s.weight)];
  const risk = 1 - parts.reduce((keep, e) => keep * (1 - Math.min(Math.max(e, 0), 1)), 1);

  const strong = red.some((s) => s.weight >= STRONG) || Object.values(answers).some((p) => p >= YES_AT);
  if (strong) return risk;
  const trust = 1 - signals.filter((s) => s.flag && s.trust).reduce((keep, s) => keep * (1 - s.weight), 1);
  return risk * (1 - Math.min(trust, MAX_TRUST_DISCOUNT));
}

function label(p: number): Label {
  if (p >= NIXED_AT) return "nixed";
  if (p < WORTH_A_LOOK_BELOW) return "worth_a_look";
  return "caution";
}

/**
 * A listing already stored was fetched again: keep its facts fresh (phones, agent, photos, price) so the
 * contact buttons and feed show what the site says now. The verdict is left alone, so this costs nothing.
 */
export function refreshListing(l: Listing): void {
  db.prepare("UPDATE listings SET url = ?, area = ?, beds = ?, price_per_year = ?, data = ? WHERE id = ?").run(
    l.url, l.area, l.beds, l.pricePerYear, JSON.stringify(l), l.id,
  );
}

export function existingVerdict(listingId: string): Verdict | null {
  const row = db.prepare("SELECT data FROM verdicts WHERE listing_id = ?").get(listingId) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as Verdict) : null;
}

/**
 * Judge one listing: rules → copycat → Jev questions, combined in code. Verdicts are shared by everyone, so a listing
 * that's already been judged is reused rather than paid for again. The listing is only stored
 * once its verdict succeeds, so a failed check leaves nothing half-saved.
 */
export async function checkListing(l: Listing, pack: CityPack): Promise<Verdict> {
  const known = existingVerdict(l.id);
  if (known) return known;

  const signals = [...runRules(l, pack), ...copycatCheck(l), ...profileSignals(l)];
  const answers = await judge(l, pack);
  const probability = combine(answers, signals);
  const verdict: Verdict = {
    listingId: l.id,
    probability,
    label: label(probability),
    reasons: [
      ...signals.filter((s) => s.flag && !s.trust).map((s) => s.reason), // red flags only; good signs show as "came back clean"
      ...Object.entries(answers).filter(([, p]) => p >= YES_AT).map(([id]) => QUESTIONS[id].reason),
    ],
    signals,
  };

  db.exec("BEGIN");
  try {
    db.prepare("INSERT OR IGNORE INTO listings (id, source, url, area, beds, price_per_year, data) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
      l.id, l.source, l.url, l.area, l.beds, l.pricePerYear, JSON.stringify(l),
    );
    db.prepare("INSERT OR REPLACE INTO verdicts (listing_id, probability, label, data) VALUES (?, ?, ?, ?)").run(
      l.id, verdict.probability, verdict.label, JSON.stringify(verdict),
    );
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return verdict;
}

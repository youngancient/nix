import { db } from "../db.js";
import { judge } from "../connectors/jev.js";
import type { CityPack } from "../packs/index.js";
import type { Label, Listing, Verdict } from "../types.js";
import { copycatCheck } from "./copycat.js";
import { runRules } from "./rules.js";

const NIXED_AT = 0.7;
const WORTH_A_LOOK_BELOW = 0.3;

function label(p: number): Label {
  if (p >= NIXED_AT) return "nixed";
  if (p < WORTH_A_LOOK_BELOW) return "worth_a_look";
  return "caution";
}

export function existingVerdict(listingId: string): Verdict | null {
  const row = db.prepare("SELECT data FROM verdicts WHERE listing_id = ?").get(listingId) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as Verdict) : null;
}

/**
 * Judge one listing: rules → copycat → Jev. Verdicts are shared by everyone, so a listing
 * that's already been judged is reused rather than paid for again. The listing is only stored
 * once its verdict succeeds, so a failed check leaves nothing half-saved.
 */
export async function checkListing(l: Listing, pack: CityPack): Promise<Verdict> {
  const known = existingVerdict(l.id);
  if (known) return known;

  const signals = [...runRules(l, pack), ...copycatCheck(l)];
  const jev = await judge(l, signals);
  const verdict: Verdict = {
    listingId: l.id,
    probability: jev.probability,
    label: label(jev.probability),
    reasons: [...signals.filter((s) => s.flag).map((s) => s.reason), ...jev.reasons],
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

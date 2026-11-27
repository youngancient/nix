import { db } from "../db.js";
import type { CityPack } from "../packs/index.js";
import type { Listing, Signal } from "../types.js";

function areaMedian(area: string, beds: number | null): number | null {
  const rows = db
    .prepare(// Pasted listings are left out: they're unvetted and could skew what "normal" looks like.
      "SELECT price_per_year AS p FROM listings WHERE area = ? AND (? IS NULL OR beds = ?) AND price_per_year IS NOT NULL AND id NOT LIKE 'pasted:%' ORDER BY p")
    .all(area, beds, beds) as { p: number }[];
  if (rows.length < 5) return null; // not enough data yet
  return rows[Math.floor(rows.length / 2)].p;
}

export function runRules(l: Listing, pack: CityPack): Signal[] {
  const text = `${l.title}\n${l.text}`;
  const signals: Signal[] = pack.phraseRules.map((r) => {
    const flag = r.patterns.some((p) => p.test(text));
    return { rule: r.rule, flag, weight: flag ? r.weight : 0, reason: r.reason };
  });

  const median = areaMedian(l.area, l.beds);
  if (median && l.pricePerYear) {
    const flag = l.pricePerYear < median * pack.tooCheapRatio;
    signals.push({
      rule: "price_too_good",
      flag,
      weight: flag ? 0.6 : 0,
      reason: `Price is ${Math.round((l.pricePerYear / median) * 100)}% of similar homes nearby.`,
    });
  }

  return [...signals, ...(pack.extraRules?.(l) ?? [])];
}

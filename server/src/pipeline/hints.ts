import { runActor } from "../connectors/apify.js";
import type { CityPack } from "../packs/index.js";
import { inAreas } from "../search.js";
import type { Search } from "../types.js";
import { normalize } from "./normalize.js";

/** Concrete next steps when a search found nothing: what the size really costs, and what the budget really gets. */
export type Hints = {
  /** Same size, any price: the cheapest one seen, so "raise budget to X" is a real number. */
  cheapestAtSize?: { price: number; count: number };
  /** Same budget, any size: which sizes do fit, most common first. */
  sizesInBudget?: { beds: number; count: number }[];
};

/**
 * Two small relaxed fetches (one per relaxed filter). Only for a search someone just saved and
 * that came back empty, so it costs ~2 actor runs, once. Fails quietly: hints are a nice-to-have.
 */
export async function nearMisses(search: Search, pack: CityPack, log: (msg: string, extra?: unknown) => void): Promise<Hints> {
  const source = pack.sources[0];
  if (!source) return {};
  const parents = Object.fromEntries(pack.meta.areas.filter((a) => a.within).map((a) => [a.slug, a.within!]));
  const fetchAll = async (beds: number, maxPrice: number) => {
    const out = [];
    for (const area of search.areas) {
      try {
        const items = await runActor(source.actorId, source.buildInput(area, beds, maxPrice));
        out.push(...items.map((i) => normalize(source.name, i, pack)).filter((l) => !l.area || inAreas(l.area, search.areas, parents)));
      } catch (err) {
        log(`hint fetch ${source.name} / ${area} failed`, err);
      }
    }
    return out;
  };

  const hints: Hints = {};
  // 0 = no price cap.
  const sameSize = (await fetchAll(search.beds, 0)).filter((l) => l.beds === search.beds && l.pricePerYear != null);
  if (sameSize.length) hints.cheapestAtSize = { price: Math.min(...sameSize.map((l) => l.pricePerYear!)), count: sameSize.length };

  const inBudget = (await fetchAll(0, search.budgetPerYear)).filter((l) => l.beds != null && l.beds !== search.beds && (l.pricePerYear ?? Infinity) <= search.budgetPerYear);
  const bySize = new Map<number, number>();
  for (const l of inBudget) bySize.set(l.beds!, (bySize.get(l.beds!) ?? 0) + 1);
  if (bySize.size) hints.sizesInBudget = [...bySize].map(([beds, count]) => ({ beds, count })).sort((a, b) => b.count - a.count);
  return hints;
}

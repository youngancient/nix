import { db } from "../db.js";
import { runActor } from "../connectors/apify.js";
import { getPack, packs } from "../packs/index.js";
import type { Listing, Search } from "../types.js";
import { matchesSearch } from "../search.js";
import { checkListing, existingVerdict } from "./check.js";
import { deliver } from "./deliver.js";
import { normalize } from "./normalize.js";

let running = false;

/**
 * One watcher run for everyone. Each (city, source, area) is fetched once, using the loosest
 * filters among the people watching it; each listing is judged once; then each listing goes to
 * every person whose search it actually matches.
 */
export async function tick(log: (msg: string, extra?: unknown) => void) {
  if (running) return { skipped: "already running" };
  running = true;
  try {
    const people = (db.prepare("SELECT user_id, data FROM searches").all() as { user_id: string; data: string }[]).map((r) => ({
      userId: r.user_id,
      search: JSON.parse(r.data) as Search,
    }));
    if (!people.length) return { skipped: "no searches yet" };

    // Group what to fetch: city → area → loosest filters across everyone watching that area.
    const plan = new Map<string, Map<string, { beds: number; maxPrice: number }>>();
    for (const { search } of people) {
      if (!packs[search.city]) continue;
      const areas = plan.get(search.city) ?? new Map();
      for (const area of search.areas) {
        const cur = areas.get(area);
        areas.set(area, { beds: Math.min(cur?.beds ?? search.beds, search.beds), maxPrice: Math.max(cur?.maxPrice ?? 0, search.budgetPerYear) });
      }
      plan.set(search.city, areas);
    }

    const failedAreas = new Map<string, Set<string>>(); // city → areas with a failed source
    let checked = 0;
    let delivered = 0;
    const matched = new Map<string, number>(); // userId → new items this run

    for (const [city, areas] of plan) {
      const pack = getPack(city);
      for (const source of pack.sources) {
        for (const [area, f] of areas) {
          let items: Record<string, any>[];
          try {
            items = await runActor(source.actorId, source.buildInput(area, f.beds, f.maxPrice));
          } catch (err) {
            log(`source ${source.name} / ${area} failed`, err); // one bad source never stops the rest
            (failedAreas.get(city) ?? failedAreas.set(city, new Set()).get(city)!).add(area);
            continue;
          }
          for (const item of items) {
            const l: Listing = normalize(source.name, item);
            const who = people.filter((p) => p.search.city === city && matchesSearch(l, p.search));
            if (!who.length) continue;
            let v = existingVerdict(l.id); // judged before (for anyone): reuse, don't pay again
            try {
              if (!v) {
                v = await checkListing(l, pack);
                checked++;
              }
            } catch (err) {
              log(`check failed for ${l.id}`, err);
              continue;
            }
            for (const p of who) {
              if (await deliver(p.userId, l, v, "watch", pack, p.search, log)) {
                delivered++;
                matched.set(p.userId, (matched.get(p.userId) ?? 0) + 1);
              }
            }
          }
        }
      }
    }

    const run = db.prepare("INSERT INTO watch_runs (user_id, matched, failed_sources) VALUES (?, ?, ?)");
    for (const p of people) {
      const failed = p.search.areas.filter((a) => failedAreas.get(p.search.city)?.has(a)).length;
      run.run(p.userId, matched.get(p.userId) ?? 0, failed);
    }
    return { people: people.length, checked, delivered };
  } finally {
    running = false;
  }
}

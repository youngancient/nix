import { db, getState, pruneFeeds, setState } from "../db.js";
import { config } from "../config.js";
import { runActor } from "../connectors/apify.js";
import { getPack, packs } from "../packs/index.js";
import type { Listing, Search } from "../types.js";
import { matchesSearch } from "../search.js";
import { setProgress } from "../feed.js";
import { checkListing, existingVerdict, refreshListing } from "./check.js";
import { deliver } from "./deliver.js";
import { normalize } from "./normalize.js";
import { nearMisses } from "./hints.js";
import { sendAlerts } from "./alerts.js";

/**
 * The run in progress, if any. A Sprite freezes the process while it sleeps, so a run started by saving a search
 * (nobody holding a request open) can stop partway and only crawl forward on each wake. Past STALE_MINUTES it's
 * treated as abandoned: it no longer blocks new runs, and when it does end it leaves the newer run's state alone.
 */
let current: { id: number; started: number; done: Promise<void> } | null = null;
let nextId = 0;
const STALE_MINUTES = 15;
const busy = () => current !== null && Date.now() - current.started < STALE_MINUTES * 60_000;

/** A save-triggered run is skipped when every area was fetched this recently, with filters at least as wide. */
const FRESH_MINUTES = 60;
type Fetched = { at: string; beds: number; maxPrice: number };
const fetchedKey = (city: string, source: string, area: string) => `fetched:${city}:${source}:${area}`;

/**
 * Was this search already covered by a fetch in the last hour? Every area, from every source, must have been
 * fetched with a price cap at least as high and a bedroom minimum at least as low: then the listings it found
 * include everything this search could match, and the feed already shows them. Kept in the database, so it
 * holds across a Sprite pause.
 */
export function recentlyCovered(search: Search): boolean {
  const pack = packs[search.city];
  if (!pack?.sources.length) return false;
  return search.areas.every((area) =>
    pack.sources.every((s) => {
      const raw = getState(fetchedKey(search.city, s.name, area));
      if (!raw) return false;
      const f = JSON.parse(raw) as Fetched;
      return Date.now() - Date.parse(f.at) < FRESH_MINUTES * 60_000 && f.maxPrice >= search.budgetPerYear && f.beds <= search.beds;
    }),
  );
}
// People who saved a search while another run was going. Their runs start once it ends.
let queued: Set<string> | null = null;

/**
 * One watcher run for everyone. Each (city, source, area) is fetched once, using the loosest
 * filters among the people watching it; each listing is judged once; then each listing goes to
 * every person whose search it actually matches. With onlyUser, runs just for that person
 * (used right after they save a search, so the feed fills without waiting for the cron).
 */
export async function tick(log: (msg: string, extra?: unknown) => void, onlyUser?: string) {
  // The cron waits for the run in progress instead of queueing: its request stays open, which keeps the
  // Sprite awake until the run (and the alert emails) are done.
  // It stops waiting once that run goes stale.
  while (!onlyUser && busy()) {
    const left = current!.started + STALE_MINUTES * 60_000 - Date.now();
    await Promise.race([current!.done, new Promise((r) => setTimeout(r, Math.max(left, 0)))]);
  }
  if (onlyUser && busy()) {
    (queued ??= new Set()).add(onlyUser);
    setProgress(onlyUser, { state: "looking", areas: [], seen: 0, matched: 0 });
    return { queued: true };
  }
  const id = ++nextId;
  let finish!: () => void;
  current = { id, started: Date.now(), done: new Promise<void>((r) => (finish = r)) };
  let active: string[] = []; // people whose progress must end as "done" even if the run throws
  try {
    const rows = onlyUser
      ? db.prepare("SELECT user_id, data FROM searches WHERE user_id = ?").all(onlyUser)
      : // The cron only watches for people who've opened Nix lately: an unread feed still costs Apify and Jev credit.
        db
          .prepare("SELECT s.user_id, s.data FROM searches s JOIN users u ON u.id = s.user_id WHERE u.last_seen_at IS NULL OR u.last_seen_at >= datetime('now', ?)")
          .all(`-${config.pauseAfterDays} days`);
    const people = (rows as { user_id: string; data: string }[]).map((r) => ({
      userId: r.user_id,
      search: JSON.parse(r.data) as Search,
    }));
    if (!people.length) {
      // A queued run for someone set them to "looking": end it, or their feed shows a loader forever.
      if (onlyUser) setProgress(onlyUser, { state: "done", areas: [], seen: 0, matched: 0 });
      return { skipped: "no searches yet" };
    }
    if (!onlyUser) pruneFeeds(); // the cron run tidies feeds: unsaved items past 30 days go
    active = people.map((p) => p.userId);
    for (const p of people) setProgress(p.userId, { state: "looking", areas: p.search.areas, seen: 0, matched: 0 });
    const seen = new Map<string, number>(); // userId → listings fetched in their areas
    const fits = new Map<string, number>(); // userId → of those, how many fit their search
    const bump = (m: Map<string, number>, id: string) => m.set(id, (m.get(id) ?? 0) + 1);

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
      const slugs = pack.meta.areas.map((a) => a.slug);
      const parents = Object.fromEntries(pack.meta.areas.filter((a) => a.within).map((a) => [a.slug, a.within!]));
      for (const source of pack.sources) {
        for (const [area, f] of areas) {
          let items: Record<string, any>[];
          try {
            items = await runActor(source.actorId, source.buildInput(area, f.beds, f.maxPrice));
            setState(fetchedKey(city, source.name, area), JSON.stringify({ at: new Date().toISOString(), beds: f.beds, maxPrice: f.maxPrice } satisfies Fetched));
          } catch (err) {
            log(`source ${source.name} / ${area} failed`, err); // one bad source never stops the rest
            (failedAreas.get(city) ?? failedAreas.set(city, new Set()).get(city)!).add(area);
            continue;
          }
          const watching = people.filter((p) => p.search.city === city && p.search.areas.includes(area));
          for (const p of watching) seen.set(p.userId, (seen.get(p.userId) ?? 0) + items.length);
          for (const item of items) {
            const l: Listing = normalize(source.name, item, pack);
            refreshListing(l); // no-op for a listing never seen before
            const who = people.filter((p) => p.search.city === city && matchesSearch(l, p.search, parents));
            if (!who.length) continue;
            for (const p of who) {
              bump(fits, p.userId);
              setProgress(p.userId, { state: "checking", areas: p.search.areas, seen: seen.get(p.userId) ?? 0, matched: fits.get(p.userId)! });
            }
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

    const run = db.prepare("INSERT INTO watch_runs (user_id, matched, failed_sources, seen) VALUES (?, ?, ?, ?)");
    for (const p of people) {
      const failed = p.search.areas.filter((a) => failedAreas.get(p.search.city)?.has(a)).length;
      run.run(p.userId, matched.get(p.userId) ?? 0, failed, seen.get(p.userId) ?? 0);
      const done = { state: "done" as const, areas: p.search.areas, seen: seen.get(p.userId) ?? 0, matched: fits.get(p.userId) ?? 0 };
      // Just saved a search and nothing fit: look a little wider once, so Nix can say exactly what to change.
      const hints = onlyUser && !done.matched && !failed && packs[p.search.city] ? await nearMisses(p.search, getPack(p.search.city), log) : undefined;
      setProgress(p.userId, { ...done, hints });
    }
    active = [];
    // Cron runs only: someone who just saved a search is watching the feed live already.
    const alerts = onlyUser ? undefined : await sendAlerts(people, packs, log).catch((err) => (log("alerts failed", err), undefined));
    return { people: people.length, checked, delivered, alerts };
  } finally {
    for (const id of active) setProgress(id, { state: "done", areas: [], seen: 0, matched: 0 });
    finish();
    if (current?.id !== id) return; // this run was abandoned as stale; a newer run owns the state now
    current = null;
    const next = queued;
    queued = null;
    if (next) for (const id of next) void tick(log, id).catch((err) => log("queued run failed", err));
  }
}

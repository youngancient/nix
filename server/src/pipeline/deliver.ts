import { db } from "../db.js";
import { feed } from "../feed.js";
import { ask, NIX_VOICE } from "../connectors/claude.js";
import type { CityPack } from "../packs/index.js";
import type { Listing, Verdict, Search } from "../types.js";

/**
 * Put a judged listing in one person's feed. Listings found by the watcher that pass get
 * a short alert written for that person's search; pasted ones don't need one.
 * Returns false if it was already in their feed.
 */
export async function deliver(
  userId: string, l: Listing, v: Verdict, via: "watch" | "paste", pack: CityPack, search: Search | null,
  log: (msg: string, extra?: unknown) => void,
): Promise<boolean> {
  const added = db.prepare("INSERT OR IGNORE INTO user_items (user_id, listing_id, via) VALUES (?, ?, ?)").run(userId, l.id, via);
  if (added.changes !== 1) return false;

  let ping: string | undefined;
  if (via === "watch" && v.label === "worth_a_look") {
    try {
      ping = await ask(
        NIX_VOICE,
        `Write a 2-sentence ping for this listing: what's good for this renter and one thing to confirm.
Local norms: ${pack.norms.join(" ")}
Their search: ${JSON.stringify(search ? { areas: search.areas, beds: search.beds, budgetPerYear: search.budgetPerYear, mustHaves: search.mustHaves } : {})}
<listing>${JSON.stringify({ title: l.title, area: l.area, beds: l.beds, pricePerYear: l.pricePerYear })}</listing>`,
      );
      db.prepare("UPDATE user_items SET ping = ? WHERE user_id = ? AND listing_id = ?").run(ping, userId, l.id);
    } catch (err) {
      log(`ping for ${l.id} failed; delivering without one`, err); // the listing still reaches them
    }
  }
  feed.emit("item", { userId, item: { listing: l, verdict: { ...v, ping }, checkedAt: new Date().toISOString(), saved: false } });
  return true;
}

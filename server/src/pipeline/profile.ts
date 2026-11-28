import type { Listing, Signal } from "../types.js";

const YEAR = 365 * 24 * 3600_000;

/**
 * Free signals from the listing's own page: who posted it, how long they've been on the site, how it was posted.
 * No API calls. Red flags add to the risk like any rule. Trust signals (trust: true) can only *lower* it, and only
 * when nothing strong points the other way (see check.ts), so an old account can't rescue an obvious scam.
 * Every check here skips quietly when the source didn't give the field (pasted text, older listings).
 */
export function profileSignals(l: Listing, now = new Date()): Signal[] {
  const out: Signal[] = [];
  const thisYear = now.getFullYear();
  const since = l.agent?.since ?? null;

  if (since != null) {
    const newAccount = since >= thisYear;
    out.push({ rule: "new_account", flag: newAccount, weight: newAccount ? 0.25 : 0, reason: "The agent only joined the site this year." });
    if (thisYear - since >= 3)
      out.push({ rule: "long_standing_agent", flag: true, trust: true, weight: 0.2, reason: `The agent has been on the site since ${since}.` });
  }

  if (l.tier) out.push({ rule: "paid_listing", flag: true, trust: true, weight: 0.1, reason: "It's a paid listing on the site, which scammers rarely bother with." });

  // Only the source's own photo count: counting returned images can undercount (some actors send one thumbnail).
  if (l.photoCount != null) {
    const few = l.photoCount <= 1;
    out.push({ rule: "few_photos", flag: few, weight: few ? (l.photoCount === 0 ? 0.3 : 0.2) : 0, reason: l.photoCount === 0 ? "There are no photos." : "There's only one photo." });
  }

  const phones = l.phones ?? (l.phone ? [l.phone] : []);
  if (l.whatsapp && phones.length) {
    const odd = !phones.includes(l.whatsapp);
    out.push({ rule: "whatsapp_mismatch", flag: odd, weight: odd ? 0.15 : 0, reason: "The WhatsApp number isn't one of the listed phone numbers." });
  }

  if (l.postedAt) {
    const age = now.getTime() - Date.parse(l.postedAt);
    const stale = age > YEAR / 3; // ~4 months
    if (!isNaN(age))
      out.push({ rule: "stale_listing", flag: stale, weight: stale ? 0.1 : 0, reason: "It was posted months ago. It may be gone, or kept up to bait people." });
  }
  return out;
}

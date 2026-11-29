import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";
import { mailReady, sendMail } from "../connectors/mail.js";
import { db, getState, setState, sqliteTime } from "../db.js";
import { areaParents, type CityPack } from "../packs/index.js";
import { matchesSearch } from "../search.js";
import type { Listing, Search, Verdict } from "../types.js";

const CAP_HOURS = 12;
const QUIET_FROM = 22; // 10pm local
const QUIET_UNTIL = 7; // 7am local
const SHOW = 3; // listings shown in full; the rest are "and N more"
const QUEUE_DAYS = 3; // finds older than this aren't news any more

/** A key for unsubscribe links, made once and kept in the database (no extra secret to configure). */
function unsubKey(): string {
  let k = getState("unsub_key");
  if (!k) setState("unsub_key", (k = randomBytes(32).toString("hex")));
  return k;
}
const sign = (userId: string) => createHmac("sha256", unsubKey()).update(`unsub:${userId}`).digest("base64url");

export function unsubscribeUrl(userId: string): string {
  return `${config.appUrl}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=${sign(userId)}`;
}

/** True if the link really came from an email Nix sent this person. */
export function unsubscribeOk(userId: string, token: string): boolean {
  const a = Buffer.from(sign(userId)), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Listing text is untrusted: it goes into HTML only escaped. */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function localHour(tz: string, now: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(now));
}

const money = (pack: CityPack, perYear: number | null) => {
  if (perYear == null) return "Price not stated";
  const monthly = pack.meta.rentPeriod === "month";
  const n = new Intl.NumberFormat(pack.meta.locale, { style: "currency", currency: pack.currency, notation: "compact", maximumFractionDigits: 1 }).format(monthly ? perYear / 12 : perYear);
  return `${n}/${monthly ? "mo" : "yr"}`;
};
const placeName = (pack: CityPack, slug: string) => pack.meta.areas.find((a) => a.slug === slug)?.name ?? slug;
const sizeName = (pack: CityPack, beds: number | null) => (beds == null ? "" : pack.meta.bedOptions.find((b) => b.beds === beds)?.label ?? `${beds}-bed`);

type Queued = { listing: Listing; ping: string | null };

/**
 * After a cron run: email each person their new "worth a look" finds, at most once every 12 hours and never
 * during quiet hours. Finds wait in the queue (user_items without alerted_at) until an email can go.
 * Queued finds that no longer fit their current search are left out, and nothing is ever emailed twice.
 * One person's failed send is logged and skipped; it never stops the others.
 */
export async function sendAlerts(people: { userId: string; search: Search }[], packs: Record<string, CityPack>, log: (msg: string, extra?: unknown) => void, now = new Date()) {
  if (!mailReady()) return { skipped: "mail not set up" };
  let sent = 0;
  for (const { userId, search } of people) {
    const pack = packs[search.city];
    if (!pack) continue;
    const hour = localHour(pack.timeZone, now);
    if (hour >= QUIET_FROM || hour < QUIET_UNTIL) continue;

    const user = db.prepare("SELECT email, alerts_on AS on_, last_alert_at AS last FROM users WHERE id = ?").get(userId) as
      | { email: string; on_: number; last: string | null }
      | undefined;
    if (!user || !user.on_) continue;
    if (user.last && now.getTime() - Date.parse(sqliteTime(user.last)) < CAP_HOURS * 3_600_000) continue;

    const rows = db
      .prepare(
        `SELECT ui.listing_id AS id, l.data AS l, v.data AS v, ui.ping AS ping
         FROM user_items ui JOIN listings l ON l.id = ui.listing_id JOIN verdicts v ON v.listing_id = ui.listing_id
         WHERE ui.user_id = ? AND ui.via = 'watch' AND ui.alerted_at IS NULL AND v.label = 'worth_a_look'
           AND ui.created_at >= datetime('now', ?)
         ORDER BY ui.created_at DESC`,
      )
      .all(userId, `-${QUEUE_DAYS} days`) as { id: string; l: string; v: string; ping: string | null }[];
    const parents = areaParents(pack);
    const fresh: Queued[] = rows
      .map((r) => ({ listing: JSON.parse(r.l) as Listing, verdict: JSON.parse(r.v) as Verdict, ping: r.ping }))
      .filter((r) => matchesSearch(r.listing, search, parents))
      .map(({ listing, ping }) => ({ listing, ping }));
    if (!fresh.length) continue;

    const { subject, text, html } = digest(pack, search, fresh, userId);
    try {
      await sendMail(user.email, subject, text, html);
    } catch (err) {
      log(`alert email for ${userId} failed`, err); // queue untouched: it goes next time
      continue;
    }
    const mark = db.prepare("UPDATE user_items SET alerted_at = datetime('now') WHERE user_id = ? AND listing_id = ?");
    db.exec("BEGIN");
    for (const f of fresh) mark.run(userId, f.listing.id);
    db.prepare("UPDATE users SET last_alert_at = datetime('now') WHERE id = ?").run(userId);
    db.exec("COMMIT");
    sent++;
  }
  return { sent };
}

function digest(pack: CityPack, search: Search, items: Queued[], userId: string) {
  const where = [...new Set(items.map((i) => placeName(pack, i.listing.area)))];
  const whereText = where.length === 1 ? where[0] : where.length === 2 ? `${where[0]} and ${where[1]}` : search.areas.length > 1 ? "your areas" : where[0];
  const n = items.length;
  const subject = `${n} new place${n === 1 ? "" : "s"} worth a look in ${whereText}`;
  const shown = items.slice(0, SHOW);
  const more = n - shown.length;
  const link = (l: Listing) => `${config.appUrl}/listing/${encodeURIComponent(l.id)}`;
  const line = (i: Queued) => [sizeName(pack, i.listing.beds), placeName(pack, i.listing.area)].filter(Boolean).join(" in ");

  const text = [
    `Nix found ${n} new place${n === 1 ? "" : "s"} that fit your search.`,
    "",
    ...shown.flatMap((i) => [`${i.listing.title} — ${money(pack, i.listing.pricePerYear)}`, line(i), ...(i.ping ? [`Nix says: ${i.ping}`] : []), link(i.listing), ""]),
    ...(more ? [`And ${more} more in your feed: ${config.appUrl}/feed`, ""] : []),
    "Open each one in Nix before contacting anyone: the checks and the viewing checklist are there. Pay nothing before you've seen the place.",
    "",
    `Stop these emails: ${unsubscribeUrl(userId)}`,
  ].join("\n");

  const card = (i: Queued) => `
<div style="border:2px solid #1C1548;border-radius:16px;padding:14px 16px;margin:0 0 12px">
  <p style="margin:0 0 4px;font-weight:700;color:#4A4370">${esc(line(i))}</p>
  <p style="margin:0 0 4px;font-size:18px;font-weight:700">${esc(i.listing.title)}</p>
  <p style="margin:0 0 8px;font-size:20px;font-weight:800">${esc(money(pack, i.listing.pricePerYear))}</p>
  ${i.ping ? `<p style="margin:0 0 10px;background:#FFD23F;border-radius:12px 12px 12px 4px;padding:8px 12px">${esc(i.ping)}</p>` : ""}
  <a href="${esc(link(i.listing))}" style="color:#5B2EFF;font-weight:700">See it in Nix</a>
</div>`;
  const html = `<div style="font-family:system-ui,sans-serif;color:#1C1548;max-width:520px">
<p style="font-size:16px">Nix found <strong>${n} new place${n === 1 ? "" : "s"}</strong> that fit your search.</p>
${shown.map(card).join("")}
${more ? `<p><a href="${esc(`${config.appUrl}/feed`)}" style="color:#5B2EFF;font-weight:700">And ${more} more in your feed</a></p>` : ""}
<p style="color:#4A4370;font-size:14px">Open each one in Nix before contacting anyone: the checks and the viewing checklist are there. Pay nothing before you've seen the place.</p>
<p style="color:#888;font-size:12px">You get these because you're watching for a place on Nix. <a href="${esc(unsubscribeUrl(userId))}" style="color:#888">Stop these emails</a></p>
</div>`;
  return { subject, text, html };
}

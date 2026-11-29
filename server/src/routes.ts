import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { timingSafeEqual } from "node:crypto";
import { cleanEmail, createSignInCode, endSession, redeemSignInCode, sameOrigin, startSession, tooMany, userFrom, type User } from "./auth/auth.js";
import { config } from "./config.js";
import { sendSignInCode } from "./connectors/mail.js";
import { randomUUID } from "node:crypto";
import { db, getState, MAX_KEPT_SEARCHES, setState, sqliteTime, touchUser } from "./db.js";
import { feed, progressOf, type FeedEvent, type ProgressEvent } from "./feed.js";
import { ask, NIX_VOICE } from "./connectors/claude.js";
import { areaParents, getPack, packs, publicPack } from "./packs/index.js";
import { checkListing } from "./pipeline/check.js";
import { deliver } from "./pipeline/deliver.js";
import { CantRead, listingFromText, listingFromUrl, parseUrl } from "./pipeline/paste.js";
import { recentlyCovered, tick } from "./pipeline/tick.js";
import { unsubscribeOk } from "./pipeline/alerts.js";
import type { AreaGuide, Listing, Verdict, Search } from "./types.js";
import { BadInput, matchesSearch, parseSearch, validateSearch } from "./search.js";

function searchOf(userId: string): Search | null {
  const row = db.prepare("SELECT data FROM searches WHERE user_id = ?").get(userId) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as Search) : null;
}

function cityOf(given: unknown, userId: string): string {
  if (typeof given === "string" && packs[given]) return given;
  return searchOf(userId)?.city ?? "lagos";
}

/** The signed-in user, or a 401 already sent. Also marks them as seen, and restarts watching if it had paused. */
function need(req: FastifyRequest, reply: FastifyReply): User | null {
  const u = userFrom(req, reply);
  if (!u) {
    reply.code(401).send({ error: "signed_out", message: "Sign in to use Nix." });
    return null;
  }
  if (touchUser(u.id, config.pauseAfterDays) && searchOf(u.id)) {
    void tick((msg, extra) => req.log.error({ err: extra }, msg), u.id).catch((err) => req.log.error({ err }, "welcome-back run failed"));
  }
  return u;
}

type Row = { l: string; v: string; at: string; ping: string | null; saved: string | null; via: string };
const ROW_SQL = `SELECT l.data AS l, v.data AS v, v.created_at AS at, ui.ping AS ping, ui.saved_at AS saved, ui.via AS via
  FROM user_items ui JOIN listings l ON l.id = ui.listing_id JOIN verdicts v ON v.listing_id = ui.listing_id`;

/** One listing in one person's feed: the shared listing and verdict, plus their own alert text and saved mark. */
function feedRow(userId: string, listingId: string) {
  return db.prepare(`${ROW_SQL} WHERE ui.user_id = ? AND ui.listing_id = ?`).get(userId, listingId) as Row | undefined;
}

function toItem(r: Row) {
  const verdict = JSON.parse(r.v) as Verdict;
  if (r.ping) verdict.ping = r.ping;
  return { listing: JSON.parse(r.l) as Listing, verdict, checkedAt: sqliteTime(r.at), saved: !!r.saved };
}

function secretOk(given: unknown): boolean {
  if (!config.tickSecret || typeof given !== "string") return false;
  const a = Buffer.from(given), b = Buffer.from(config.tickSecret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function routes(app: FastifyInstance) {
  // Writes must come from Nix's own pages, not another site riding on someone's cookie.
  app.addHook("onRequest", async (req, reply) => {
    if (req.method !== "GET" && req.url.startsWith("/api/") && !sameOrigin(req)) return reply.code(403).send({ error: "forbidden", message: "Nix couldn't accept that request. Reload the page and try again." });
  });

  app.get("/healthz", async () => ({ ok: true }));

  app.post("/tick", async (req, reply) => {
    if (!secretOk(req.headers["x-tick-secret"])) return reply.code(401).send({ error: "unauthorized" });
    // Kept in the database, not memory: the Sprite pauses between pings and may wake cold.
    const last = getState("last_cron_tick");
    const since = last ? (Date.now() - Date.parse(last)) / 60_000 : Infinity;
    if (since < config.tickMinMinutes) return { skipped: `last run ${Math.round(since)} min ago; minimum gap is ${config.tickMinMinutes} min` };
    setState("last_cron_tick", new Date().toISOString());
    try {
      return await tick((msg, extra) => req.log.error({ err: extra }, msg));
    } catch (err) {
      // The run failed: put the last-run time back so the next ping retries, instead of skipping for hours.
      if (last) setState("last_cron_tick", last);
      else db.prepare("DELETE FROM app_state WHERE key = 'last_cron_tick'").run();
      throw err;
    }
  });

  app.get("/api/packs", async () => Object.values(packs).map(publicPack));

  // ---- Sign-in by emailed code ----

  app.post<{ Body: { email?: unknown } }>("/api/auth/start", async (req, reply) => {
    const email = cleanEmail(req.body?.email);
    if (!email) return reply.code(400).send({ error: "bad_input", message: "Enter a valid email address." });
    if (tooMany(`email:${email}`, 5) || tooMany(`ip:${req.ip}`, 20))
      return reply.code(429).send({ error: "too_many", message: "That's a lot of codes for one hour. Wait a bit, then try again." });
    try {
      await sendSignInCode(email, createSignInCode(email), (m) => req.log.info(m));
    } catch (err) {
      req.log.error({ err }, "sign-in email failed");
      return reply.code(502).send({ error: "mail_failed", message: "Nix couldn't send the email just now. Try again in a minute." });
    }
    // Same answer whether or not the email has an account, so nobody can probe who uses Nix.
    return { ok: true };
  });

  app.post<{ Body: { email?: unknown; code?: unknown } }>("/api/auth/verify", async (req, reply) => {
    const email = cleanEmail(req.body?.email);
    const code = typeof req.body?.code === "string" ? req.body.code : "";
    if (!email || !code) return reply.code(400).send({ error: "bad_input", message: "Enter the 6-digit code from the email." });
    if (tooMany(`verify-ip:${req.ip}`, 30)) return reply.code(429).send({ error: "too_many", message: "That's a lot of tries. Wait a bit, then try again." });
    const r = redeemSignInCode(email, code);
    if ("error" in r)
      return reply.code(400).send(
        r.error === "wrong"
          ? { error: "wrong_code", message: "That code isn't right. Check the email and try again." }
          : { error: "code_expired", message: "That code has expired or had too many tries. Send yourself a new one." },
      );
    startSession(reply, r.user);
    return { email: r.user.email };
  });

  app.post("/api/auth/signout", async (req, reply) => {
    endSession(req, reply);
    return { ok: true };
  });

  app.get("/api/me", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    return { email: u.email };
  });

  // ---- The signed-in person's own Nix ----

  app.get("/api/search", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    return searchOf(u.id);
  });

  // Plain words in, a partial search out. Nothing is saved until the person confirms with PUT.
  app.post<{ Body: { text?: unknown; city?: unknown } }>("/api/search/parse", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    const text = req.body?.text;
    if (typeof text !== "string" || !text.trim() || text.length > 1000)
      return reply.code(400).send({ error: "bad_input", message: "Tell Nix what you want in up to 1000 characters." });
    if (tooMany(`parse:${u.id}`, 30)) return reply.code(429).send({ error: "too_many", message: "Nix has read a lot for you this hour. Use the options below, or try again later." });
    try {
      return await parseSearch(text, cityOf(req.body?.city, u.id));
    } catch (err) {
      req.log.error({ err }, "search parse failed");
      return reply.code(502).send({ error: "parse_failed", message: "Nix couldn't read that just now. Use the options below instead." });
    }
  });

  app.put("/api/search", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    let search: Search;
    try {
      search = validateSearch(req.body);
    } catch (err) {
      if (err instanceof BadInput) return reply.code(400).send({ error: "bad_input", message: err.message });
      throw err;
    }
    db.prepare("INSERT INTO searches (user_id, data) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = datetime('now')").run(
      u.id, JSON.stringify(search),
    );
    // First look right away, in the background; the feed stream picks up whatever lands.
    // Skipped when these areas were fetched in the last hour with filters at least as wide (e.g. switching back to a
    // kept search): the feed already has what a new fetch would find. Capped per hour too: each run costs Apify credit.
    if (!recentlyCovered(search) && !tooMany(`run:${u.id}`, 8)) void tick((msg, extra) => req.log.error({ err: extra }, msg), u.id).catch((err) => req.log.error({ err }, "first run failed"));
    return search;
  });

  // view=current (default): what fits the current search, plus links they pasted. view=saved: their hearted listings.
  // "Fits" is worked out here, not stored, so switching back to a kept search brings its listings straight back.
  app.get<{ Querystring: { view?: string } }>("/api/feed", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    if (req.query.view === "saved") {
      return (db.prepare(`${ROW_SQL} WHERE ui.user_id = ? AND ui.saved_at IS NOT NULL ORDER BY ui.saved_at DESC`).all(u.id) as Row[]).map(toItem);
    }
    const search = searchOf(u.id);
    const parents = search && packs[search.city] ? areaParents(packs[search.city]) : {};
    const rows = db.prepare(`${ROW_SQL} WHERE ui.user_id = ? ORDER BY ui.created_at DESC LIMIT 500`).all(u.id) as Row[];
    return rows
      .filter((r) => r.via === "paste" || !search || matchesSearch(JSON.parse(r.l) as Listing, search, parents))
      .slice(0, 50)
      .map(toItem);
  });

  // Heart or un-heart a listing already in this person's feed.
  app.put<{ Params: { id: string }; Body: { saved?: unknown } }>("/api/listing/:id/saved", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    if (typeof req.body?.saved !== "boolean") return reply.code(400).send({ error: "bad_input", message: "Say whether to save it." });
    const res = db
      .prepare(`UPDATE user_items SET saved_at = ${req.body.saved ? "COALESCE(saved_at, datetime('now'))" : "NULL"} WHERE user_id = ? AND listing_id = ?`)
      .run(u.id, req.params.id);
    if (!res.changes) return reply.code(404).send({ error: "not_found", message: "That listing isn't in your feed anymore." });
    return { saved: req.body.saved };
  });

  // Alert emails: on by default. The toggle lives in the app; every email also carries a one-click unsubscribe link.
  app.get("/api/alerts", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    const row = db.prepare("SELECT alerts_on AS on_ FROM users WHERE id = ?").get(u.id) as { on_: number } | undefined;
    return { on: !!row?.on_ };
  });

  app.put<{ Body: { on?: unknown } }>("/api/alerts", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    if (typeof req.body?.on !== "boolean") return reply.code(400).send({ error: "bad_input", message: "Say whether to send emails." });
    db.prepare("UPDATE users SET alerts_on = ? WHERE id = ?").run(req.body.on ? 1 : 0, u.id);
    return { on: req.body.on };
  });

  // From the email itself, so no sign-in: the signed token proves the link came from Nix. Answers with a tiny page.
  app.get<{ Querystring: { u?: string; t?: string } }>("/api/unsubscribe", async (req, reply) => {
    const { u: id = "", t = "" } = req.query;
    const page = (msg: string) =>
      reply.type("text/html").send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nix</title><div style="font-family:system-ui,sans-serif;color:#1C1548;max-width:480px;margin:15vh auto;padding:0 20px"><h1 style="font-size:24px">${msg}</h1><p><a href="/feed" style="color:#5B2EFF;font-weight:700">Open Nix</a></p></div>`);
    if (!id || !t || !unsubscribeOk(id, t)) {
      reply.code(400);
      return page("That link didn't work. You can turn emails off inside Nix.");
    }
    db.prepare("UPDATE users SET alerts_on = 0 WHERE id = ?").run(id);
    return page("Done. Nix won't email you new finds. You can turn them back on inside Nix any time.");
  });

  // Kept searches: at most 3, only the ones the person chose to keep. Switching = PUT /api/search with one of these.
  const keptOf = (userId: string) =>
    (db.prepare("SELECT id, data, created_at AS at FROM kept_searches WHERE user_id = ? ORDER BY created_at DESC").all(userId) as { id: string; data: string; at: string }[])
      .map((r) => ({ id: r.id, search: JSON.parse(r.data) as Search, keptAt: sqliteTime(r.at) }));

  app.get("/api/searches/kept", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    return keptOf(u.id);
  });

  app.post("/api/searches/kept", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    const search = searchOf(u.id);
    if (!search) return reply.code(400).send({ error: "bad_input", message: "Tell Nix what you're looking for first." });
    const kept = keptOf(u.id);
    const data = JSON.stringify(search);
    if (kept.some((k) => JSON.stringify(k.search) === data)) return kept; // already kept: nothing to do
    if (kept.length >= MAX_KEPT_SEARCHES)
      return reply.code(409).send({ error: "too_many", message: `You can keep ${MAX_KEPT_SEARCHES} searches. Remove one to keep this.` });
    db.prepare("INSERT INTO kept_searches (id, user_id, data) VALUES (?, ?, ?)").run(randomUUID(), u.id, data);
    return keptOf(u.id);
  });

  app.delete<{ Params: { id: string } }>("/api/searches/kept/:id", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    db.prepare("DELETE FROM kept_searches WHERE id = ? AND user_id = ?").run(req.params.id, u.id);
    return keptOf(u.id);
  });

  // What the watcher is doing for this person, so the app never claims to watch when it isn't.
  // "Where should Nix go next?" Stored once per person per city.
  app.post<{ Body: { city?: unknown } }>("/api/city-request", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    const city = typeof req.body?.city === "string" ? req.body.city.trim().replace(/\s+/g, " ") : "";
    if (!city || city.length > 60) return reply.code(400).send({ error: "bad_input", message: "Type a city name, up to 60 characters." });
    if (tooMany(`city:${u.id}`, 10)) return reply.code(429).send({ error: "too_many", message: "Thanks, Nix has your requests. Try again later." });
    db.prepare("INSERT OR IGNORE INTO city_requests (user_id, city) VALUES (?, ?)").run(u.id, city.toLowerCase());
    return { ok: true };
  });

  app.get("/api/status", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    const search = searchOf(u.id);
    // No search yet still has a city (the default): links from its sources can be read before anyone saves a search.
    const pack = packs[cityOf(search?.city, u.id)];
    const last = db.prepare("SELECT at, matched, seen, failed_sources AS failed FROM watch_runs WHERE user_id = ? ORDER BY id DESC LIMIT 1").get(u.id) as
      | { at: string; matched: number; seen: number; failed: number }
      | undefined;
    return {
      hasSearch: !!search,
      sources: pack?.sources.length ?? 0,
      lastRun: last ? { at: sqliteTime(last.at), checked: last.matched, seen: last.seen, failedSources: last.failed } : null,
      progress: progressOf.get(u.id) ?? null,
    };
  });

  // Live feed over Server-Sent Events: only this person's listings.
  app.get("/api/feed/stream", (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    reply.raw.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
    const send = (e: FeedEvent) => e.userId === u.id && reply.raw.write(`data: ${JSON.stringify(e.item)}\n\n`);
    const sendProgress = (e: ProgressEvent) => e.userId === u.id && reply.raw.write(`event: progress\ndata: ${JSON.stringify(e.progress)}\n\n`);
    const ping = setInterval(() => reply.raw.write(": ping\n\n"), 25_000);
    feed.on("item", send);
    feed.on("progress", sendProgress);
    req.raw.on("close", () => {
      clearInterval(ping);
      feed.off("item", send);
      feed.off("progress", sendProgress);
    });
  });

  // A listing is only visible to people it reached. Anyone else gets "not found", never someone else's data.
  app.get<{ Params: { id: string } }>("/api/listing/:id", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    const row = feedRow(u.id, req.params.id);
    if (!row) return reply.code(404).send({ error: "not_found", message: "Nix hasn't checked that listing for you." });
    return toItem(row);
  });

  // Landlord questions are about the listing, not the person, so they're drafted once and shared.
  app.post<{ Params: { id: string } }>("/api/listing/:id/questions", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    const row = feedRow(u.id, req.params.id);
    if (!row) return reply.code(404).send({ error: "not_found", message: "Nix hasn't checked that listing for you." });
    const l = JSON.parse(row.l) as Listing;
    const v = JSON.parse(row.v) as Verdict;
    if (v.questions?.length) return { questions: v.questions };
    if (tooMany(`questions:${u.id}`, 30)) return reply.code(429).send({ error: "too_many", message: "You've drafted a lot of questions this hour. Try again later." });
    const pack = getPack(cityOf(undefined, u.id));
    try {
      const out = await ask(
        NIX_VOICE,
        `Draft 3 to 5 short questions a renter can copy and send to this landlord or agent before paying or visiting.
Target the red flags found. One question per line, no numbering, no intro.
Local norms: ${pack.norms.join(" ")}
Red flags: ${v.reasons.join(" | ") || "none found"}
<listing>${JSON.stringify({ title: l.title, area: l.area, beds: l.beds, pricePerYear: l.pricePerYear })}</listing>`,
      );
      const questions = out
        .split("\n")
        .map((q) => q.replace(/^[\s\-*\d.)]+/, "").trim())
        .filter((q) => q.length > 5)
        .slice(0, 5);
      if (!questions.length) throw new Error("no questions in reply");
      v.questions = questions;
      db.prepare("UPDATE verdicts SET data = ? WHERE listing_id = ?").run(JSON.stringify(v), l.id);
      return { questions };
    } catch (err) {
      req.log.error({ err }, "questions failed");
      return reply.code(502).send({ error: "questions_failed", message: "Nix couldn't draft questions just now. Try again in a minute." });
    }
  });

  // Paste-a-link: read the page through its source, or check text the person pasted when the page can't be read.
  app.post<{ Body: { url?: unknown; text?: unknown; city?: unknown } }>("/api/check", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    const url = req.body?.url ? parseUrl(req.body.url) : null;
    if (req.body?.url && !url) return reply.code(400).send({ error: "bad_input", message: "That doesn't look like a web link." });
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (text.length > 8000) return reply.code(400).send({ error: "bad_input", message: "That's too long. Paste just the listing, up to 8000 characters." });
    if (!url && !text) return reply.code(400).send({ error: "bad_input", message: "Paste a link or the listing text." });
    if (tooMany(`check:${u.id}`, 40)) return reply.code(429).send({ error: "too_many", message: "You've checked a lot of listings this hour. Try again later." });

    const pack = getPack(cityOf(req.body?.city, u.id));
    let listing: Listing;
    try {
      listing = text ? listingFromText(text, url, pack) : await listingFromUrl(url!, pack);
    } catch (err) {
      if (err instanceof CantRead) return reply.code(422).send({ error: "cant_read", message: err.message });
      throw err;
    }
    let verdict: Verdict;
    try {
      verdict = await checkListing(listing, pack);
    } catch (err) {
      req.log.error({ err }, "check failed");
      return reply.code(502).send({ error: "check_failed", message: "Nix couldn't check that just now. Try again in a minute." });
    }
    await deliver(u.id, listing, verdict, "paste", pack, null, (m, e) => req.log.error({ err: e }, m));
    return toItem(feedRow(u.id, listing.id)!);
  });

  // Area guides are shared and public. Nix never makes one up on the spot.
  app.get<{ Params: { slug: string } }>("/api/area/:slug", async (req, reply) => {
    const row = db.prepare("SELECT data FROM area_guides WHERE area = ?").get(req.params.slug) as { data: string } | undefined;
    if (!row) return reply.code(404).send({ error: "no_guide", message: "No sourced guide for this area yet." });
    return JSON.parse(row.data) as AreaGuide;
  });
}

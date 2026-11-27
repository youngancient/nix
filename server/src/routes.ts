import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { timingSafeEqual } from "node:crypto";
import { cleanEmail, createSignInCode, endSession, redeemSignInCode, sameOrigin, startSession, tooMany, userFrom, type User } from "./auth/auth.js";
import { config } from "./config.js";
import { sendSignInCode } from "./connectors/mail.js";
import { db, sqliteTime } from "./db.js";
import { feed, type FeedEvent } from "./feed.js";
import { ask, NIX_VOICE } from "./connectors/claude.js";
import { getPack, packs, publicPack } from "./packs/index.js";
import { checkListing } from "./pipeline/check.js";
import { deliver } from "./pipeline/deliver.js";
import { CantRead, listingFromText, listingFromUrl, parseUrl } from "./pipeline/paste.js";
import { tick } from "./pipeline/tick.js";
import type { AreaGuide, Listing, Verdict, Search } from "./types.js";
import { BadInput, parseSearch, validateSearch } from "./search.js";

function searchOf(userId: string): Search | null {
  const row = db.prepare("SELECT data FROM searches WHERE user_id = ?").get(userId) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as Search) : null;
}

function cityOf(given: unknown, userId: string): string {
  if (typeof given === "string" && packs[given]) return given;
  return searchOf(userId)?.city ?? "lagos";
}

/** The signed-in user, or a 401 already sent. */
function need(req: FastifyRequest, reply: FastifyReply): User | null {
  const u = userFrom(req, reply);
  if (!u) reply.code(401).send({ error: "signed_out", message: "Sign in to use Nix." });
  return u;
}

/** One listing in one person's feed: the shared listing and verdict, plus their own alert text. */
function feedRow(userId: string, listingId: string) {
  return db
    .prepare(
      `SELECT l.data AS l, v.data AS v, v.created_at AS at, ui.ping AS ping
       FROM user_items ui JOIN listings l ON l.id = ui.listing_id JOIN verdicts v ON v.listing_id = ui.listing_id
       WHERE ui.user_id = ? AND ui.listing_id = ?`,
    )
    .get(userId, listingId) as { l: string; v: string; at: string; ping: string | null } | undefined;
}

function toItem(r: { l: string; v: string; at: string; ping: string | null }) {
  const verdict = JSON.parse(r.v) as Verdict;
  if (r.ping) verdict.ping = r.ping;
  return { listing: JSON.parse(r.l) as Listing, verdict, checkedAt: sqliteTime(r.at) };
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
    return tick((msg, extra) => req.log.error({ err: extra }, msg));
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
    return search;
  });

  app.get("/api/feed", async (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    const rows = db
      .prepare(
        `SELECT l.data AS l, v.data AS v, v.created_at AS at, ui.ping AS ping
         FROM user_items ui JOIN listings l ON l.id = ui.listing_id JOIN verdicts v ON v.listing_id = ui.listing_id
         WHERE ui.user_id = ? ORDER BY ui.created_at DESC LIMIT 50`,
      )
      .all(u.id) as { l: string; v: string; at: string; ping: string | null }[];
    return rows.map(toItem);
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
    const pack = search ? packs[search.city] : undefined;
    const last = db.prepare("SELECT at, matched, failed_sources AS failed FROM watch_runs WHERE user_id = ? ORDER BY id DESC LIMIT 1").get(u.id) as
      | { at: string; matched: number; failed: number }
      | undefined;
    return {
      hasSearch: !!search,
      sources: pack?.sources.length ?? 0,
      lastRun: last ? { at: sqliteTime(last.at), checked: last.matched, failedSources: last.failed } : null,
    };
  });

  // Live feed over Server-Sent Events: only this person's listings.
  app.get("/api/feed/stream", (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    reply.raw.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
    const send = (e: FeedEvent) => e.userId === u.id && reply.raw.write(`data: ${JSON.stringify(e.item)}\n\n`);
    const ping = setInterval(() => reply.raw.write(": ping\n\n"), 25_000);
    feed.on("item", send);
    req.raw.on("close", () => {
      clearInterval(ping);
      feed.off("item", send);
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

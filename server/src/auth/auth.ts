import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { config } from "../config.js";
import { db } from "../db.js";

const CODE_MINUTES = 10;
const MAX_TRIES = 5;
const SESSION_DAYS = 30;
const COOKIE = "nix_session";
const secure = config.appUrl.startsWith("https://");

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const codeHash = (email: string, code: string) => hash(`${email}:${code}`);
const newToken = () => randomBytes(32).toString("base64url");
const isoIn = (ms: number) => new Date(Date.now() + ms).toISOString();

export interface User {
  id: string;
  email: string;
}

/** Lowercased, trimmed, plausible email, or null. */
export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

// Simple in-memory limits on sign-in requests: per email and per IP, per hour.
const hits = new Map<string, number[]>();
export function tooMany(key: string, max: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 3_600_000);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > max;
}

/** Creates a fresh 6-digit code for this email (replacing any earlier one) and returns it to send. */
export function createSignInCode(email: string): string {
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  db.prepare(
    "INSERT INTO login_codes (email, code_hash, expires_at, tries) VALUES (?, ?, ?, 0) ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, tries = 0",
  ).run(email, codeHash(email, code), isoIn(CODE_MINUTES * 60_000));
  return code;
}

export type RedeemResult = { user: User } | { error: "wrong" | "expired" };

/**
 * Checks a code. Right: the code is used up and the user (created on first sign-in) returned.
 * Wrong: counted; after MAX_TRIES wrong tries the code is dead, so 6 digits can't be guessed.
 */
export function redeemSignInCode(email: string, code: string): RedeemResult {
  const row = db.prepare("SELECT code_hash, expires_at, tries FROM login_codes WHERE email = ?").get(email) as
    | { code_hash: string; expires_at: string; tries: number }
    | undefined;
  if (!row || row.tries >= MAX_TRIES || Date.parse(row.expires_at) < Date.now()) return { error: "expired" };
  const given = Buffer.from(codeHash(email, code.replace(/\D/g, "")));
  if (!timingSafeEqual(given, Buffer.from(row.code_hash))) {
    db.prepare("UPDATE login_codes SET tries = tries + 1 WHERE email = ?").run(email);
    return { error: row.tries + 1 >= MAX_TRIES ? "expired" : "wrong" };
  }
  // Delete guarded on the same hash, so a code can't be used twice even by parallel requests.
  if (db.prepare("DELETE FROM login_codes WHERE email = ? AND code_hash = ?").run(email, row.code_hash).changes !== 1) return { error: "expired" };
  db.prepare("INSERT OR IGNORE INTO users (id, email) VALUES (?, ?)").run(randomUUID(), email);
  return { user: db.prepare("SELECT id, email FROM users WHERE email = ?").get(email) as unknown as User };
}

export function startSession(reply: FastifyReply, user: User) {
  const token = newToken();
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(hash(token), user.id, isoIn(SESSION_DAYS * 86_400_000));
  setCookie(reply, token, SESSION_DAYS * 86_400);
}

export function endSession(req: FastifyRequest, reply: FastifyReply) {
  const token = readCookie(req, COOKIE);
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash(token));
  setCookie(reply, "", 0);
}

/**
 * Who this request is from. Sessions slide: with `reply`, a session used at least a day after its last
 * renewal gets a fresh 30 days, so anyone who opens Nix once a month never has to sign in again.
 */
export function userFrom(req: FastifyRequest, reply?: FastifyReply): User | null {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const row = db
    .prepare("SELECT u.id, u.email, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?")
    .get(hash(token)) as { id: string; email: string; expires_at: string } | undefined;
  if (!row || Date.parse(row.expires_at) < Date.now()) return null;
  const full = SESSION_DAYS * 86_400_000;
  if (reply && Date.parse(row.expires_at) - Date.now() < full - 86_400_000) {
    db.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?").run(isoIn(full), hash(token));
    setCookie(reply, token, SESSION_DAYS * 86_400);
  }
  return { id: row.id, email: row.email };
}

function setCookie(reply: FastifyReply, value: string, maxAge: number) {
  reply.header("set-cookie", `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`);
}

function readCookie(req: FastifyRequest, name: string): string | null {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=") || null;
  }
  return null;
}

/** Blocks cross-site writes: a state-changing request must come from Nix's own origin when the browser says where it's from. */
export function sameOrigin(req: FastifyRequest): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser clients (curl, the pinger) send no Origin
  const host = req.headers.host;
  try {
    const o = new URL(origin);
    return o.host === host || o.origin === new URL(config.appUrl).origin;
  } catch {
    return false;
  }
}

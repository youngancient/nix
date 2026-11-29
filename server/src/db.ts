import { DatabaseSync } from "node:sqlite";
import { config } from "./config.js";

export const db = new DatabaseSync(config.dbPath);

// Renamed: "wishes" is now "searches". Carry over anyone's saved search.
// If both exist (the server ran mid-rename and made an empty "searches"), merge the old rows in, then drop "wishes".
const hasTable = (name: string) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
if (hasTable("wishes")) {
  if (!hasTable("searches")) db.exec("ALTER TABLE wishes RENAME TO searches");
  else
    db.exec(`BEGIN;
      INSERT OR IGNORE INTO searches (user_id, data, updated_at) SELECT user_id, data, updated_at FROM wishes;
      DROP TABLE wishes;
      COMMIT;`);
}

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
-- People. Nix stores only an email: no names, IDs or bank details (see PRD, "Minimal data").
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Sign-in codes: the latest one per email. Only a hash of the code is stored, and wrong tries are counted.
DROP TABLE IF EXISTS login_tokens;
CREATE TABLE IF NOT EXISTS login_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
-- Each person's search.
CREATE TABLE IF NOT EXISTS searches (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  url TEXT NOT NULL,
  area TEXT,
  beds INTEGER,
  price_per_year INTEGER,
  data TEXT NOT NULL,
  first_seen TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS verdicts (
  listing_id TEXT PRIMARY KEY REFERENCES listings(id),
  probability REAL NOT NULL,
  label TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hashes (
  kind TEXT NOT NULL,          -- phone | text | photo
  value TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  PRIMARY KEY (kind, value, listing_id)
);
CREATE TABLE IF NOT EXISTS area_guides (
  area TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  refreshed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Each person's feed: which shared listings reached them, how, and their own alert text.
CREATE TABLE IF NOT EXISTS user_items (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id TEXT NOT NULL REFERENCES listings(id),
  via TEXT NOT NULL CHECK (via IN ('watch', 'paste')),
  ping TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, listing_id)
);
CREATE INDEX IF NOT EXISTS user_items_feed ON user_items (user_id, created_at DESC);
-- One row per person per watcher run, so each person's status line is about their own search.
CREATE TABLE IF NOT EXISTS watch_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  matched INTEGER NOT NULL,
  failed_sources INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0
);
-- Cities people asked Nix to cover next: a demand signal for which pack to build.
CREATE TABLE IF NOT EXISTS city_requests (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  city TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, city)
);
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  data TEXT NOT NULL
);
`);

/** SQLite's datetime('now') is UTC without a zone marker; make it unambiguous ISO. */
export function sqliteTime(s: string): string {
  return s.replace(" ", "T") + "Z";
}

// watch_runs.seen: how many listings were fetched in the person's areas, so an empty feed can say "checked 4, none fit".
if (!(db.prepare("SELECT 1 FROM pragma_table_info('watch_runs') WHERE name = 'seen'").get())) {
  db.exec("ALTER TABLE watch_runs ADD COLUMN seen INTEGER NOT NULL DEFAULT 0");
}

// user_items.saved_at: when the person hearted it. Saved listings never expire and live in the Saved tab.
if (!(db.prepare("SELECT 1 FROM pragma_table_info('user_items') WHERE name = 'saved_at'").get())) {
  db.exec("ALTER TABLE user_items ADD COLUMN saved_at TEXT");
}

// Searches a person chose to keep (at most 3), so they can switch back in one tap.
// Nothing is kept unless they ask: editing the current search leaves no history behind.
db.exec(`
CREATE TABLE IF NOT EXISTS kept_searches (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS kept_searches_user ON kept_searches (user_id);
`);

export const MAX_KEPT_SEARCHES = 3;
export const FEED_DAYS = 30;

/** Drop unsaved feed items older than FEED_DAYS. Shared listings and verdicts stay: they're the "never pay twice" cache. */
export function pruneFeeds(): number {
  return Number(db.prepare(`DELETE FROM user_items WHERE saved_at IS NULL AND created_at < datetime('now', ?)`).run(`-${FEED_DAYS} days`).changes);
}
pruneFeeds();

// users.last_seen_at: the only thing kept about a person besides their email, so the watcher can pause for people
// who stopped opening Nix. Existing people count as seen now, so nobody is paused by the migration itself.
if (!(db.prepare("SELECT 1 FROM pragma_table_info('users') WHERE name = 'last_seen_at'").get())) {
  db.exec("ALTER TABLE users ADD COLUMN last_seen_at TEXT");
  db.exec("UPDATE users SET last_seen_at = datetime('now')");
}

// Small key/value state that must survive the Sprite pausing (in-memory state doesn't), e.g. when the cron last ran.
db.exec("CREATE TABLE IF NOT EXISTS app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
export const getState = (key: string) => (db.prepare("SELECT value FROM app_state WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? null;
export const setState = (key: string, value: string) =>
  db.prepare("INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);

/**
 * Mark a person as seen, at most once an hour. Returns true if they'd been away long enough that the
 * watcher paused for them, so the caller can start a fresh run.
 */
export function touchUser(userId: string, pauseAfterDays: number): boolean {
  const row = db.prepare("SELECT last_seen_at AS at FROM users WHERE id = ?").get(userId) as { at: string | null } | undefined;
  if (!row) return false;
  const last = row.at ? Date.parse(sqliteTime(row.at)) : 0;
  if (Date.now() - last < 3_600_000) return false;
  db.prepare("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?").run(userId);
  return Date.now() - last > pauseAfterDays * 86_400_000;
}

// Alert emails. users.alerts_on: on by default, off via the in-app toggle or the email's unsubscribe link.
// users.last_alert_at: for the 12-hour cap. user_items.alerted_at: each listing is emailed at most once.
if (!(db.prepare("SELECT 1 FROM pragma_table_info('users') WHERE name = 'alerts_on'").get())) {
  db.exec("ALTER TABLE users ADD COLUMN alerts_on INTEGER NOT NULL DEFAULT 1");
  db.exec("ALTER TABLE users ADD COLUMN last_alert_at TEXT");
}
if (!(db.prepare("SELECT 1 FROM pragma_table_info('user_items') WHERE name = 'alerted_at'").get())) {
  db.exec("ALTER TABLE user_items ADD COLUMN alerted_at TEXT");
  // Everything already in feeds counts as told, so turning alerts on doesn't email a backlog.
  db.exec("UPDATE user_items SET alerted_at = datetime('now')");
}

import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.js";
import { db } from "./db.js";

/**
 * A consistent copy of the live database, WAL included, without stopping the server: SQLite's VACUUM INTO.
 * (Copying nix.db by hand misses whatever is still in nix.db-wal.) Keeps the newest BACKUP_KEEP copies.
 * Sprite checkpoints live on the Sprite and go with it, so pull these copies off the machine too.
 */
mkdirSync(config.backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const file = join(config.backupDir, `nix-${stamp}.db`);
db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
const old = readdirSync(config.backupDir).filter((f) => /^nix-.*\.db$/.test(f)).sort().reverse().slice(config.backupKeep);
for (const f of old) rmSync(join(config.backupDir, f));
console.log(`Backed up to ${file}${old.length ? `, removed ${old.length} older` : ""}`);

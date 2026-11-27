import { createHash } from "node:crypto";
import { db } from "../db.js";
import type { Listing, Signal } from "../types.js";

/** Cheap text fingerprint: hash of the sorted set of 5-word shingles' hashes (min 8). Swap for SimHash later. */
function textFingerprint(text: string): string | null {
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length < 15) return null;
  const shingles = new Set<string>();
  for (let i = 0; i + 5 <= words.length; i++) shingles.add(words.slice(i, i + 5).join(" "));
  const mins = [...shingles]
    .map((s) => createHash("sha1").update(s).digest("hex").slice(0, 8))
    .sort()
    .slice(0, 8);
  return mins.join("");
}

// TODO: photo dHash (download thumbnails, compare with Hamming distance <= 6).

export function copycatCheck(l: Listing): Signal[] {
  const signals: Signal[] = [];
  const others = (kind: string, value: string) =>
    (db.prepare("SELECT listing_id FROM hashes WHERE kind = ? AND value = ? AND listing_id != ?").all(kind, value, l.id) as {
      listing_id: string;
    }[]).map((r) => r.listing_id);

  const save = db.prepare("INSERT OR IGNORE INTO hashes (kind, value, listing_id) VALUES (?, ?, ?)");

  if (l.phone) {
    const dupes = others("phone", l.phone).filter((id) => !id.startsWith(l.source + ":"));
    signals.push({
      rule: "copycat_phone",
      flag: dupes.length > 0,
      weight: dupes.length > 0 ? 0.4 : 0,
      reason: dupes.length ? `Same phone number is on ${dupes.length} other listing(s) on other sites.` : "Phone number not seen elsewhere.",
    });
    save.run("phone", l.phone, l.id);
  }

  const fp = textFingerprint(l.text);
  if (fp) {
    const dupes = others("text", fp);
    signals.push({
      rule: "copycat_text",
      flag: dupes.length > 0,
      weight: dupes.length > 0 ? 0.5 : 0,
      reason: dupes.length ? `Same description appears on ${dupes.length} other listing(s).` : "Description looks original.",
    });
    save.run("text", fp, l.id);
  }

  return signals;
}

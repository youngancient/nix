import type { CityPack, PhoneRules } from "../packs/index.js";
import type { Listing } from "../types.js";

/** "2.5m/yr", "1,200,000 per annum", "150k per month" → a yearly amount (currency marks are stripped by the caller). */
export function parsePricePerYear(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === "number") return raw;
  const s = raw.toLowerCase().replace(/,/g, "");
  const m = s.match(/(\d+(?:\.\d+)?)\s*(m|million|k|thousand)?/);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (m[2]?.startsWith("m")) n *= 1_000_000;
  else if (m[2]?.startsWith("k") || m[2] === "thousand") n *= 1_000;
  if (/(per|\/)\s*(month|mo)\b|monthly/.test(s)) n *= 12;
  return Math.round(n);
}

/**
 * Any way a number is written → E.164 ("+2348031234567"), using the city's own rules, or null if it isn't a number.
 * Already-international numbers (+44…, 0044…) are kept as they are, so a foreign agent's number survives too.
 */
export function normalizePhone(raw: string | null | undefined, rules: PhoneRules): string | null {
  if (!raw) return null;
  const s = raw.trim();
  let d = s.replace(/\D/g, "");
  if (s.startsWith("+")) return d.length >= 8 && d.length <= 15 ? "+" + d : null;
  if (d.startsWith("00")) return d.length >= 10 && d.length <= 17 ? "+" + d.slice(2) : null;
  const { countryCode: cc, trunkPrefix: trunk, nationalDigits: n } = rules;
  if (d.startsWith(cc) && d.length === cc.length + n) return "+" + d;
  if (trunk && d.startsWith(trunk) && d.length === trunk.length + n) d = d.slice(trunk.length);
  return d.length === n ? `+${cc}${d}` : null;
}

export function areaSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\bph(ase)?\.?\s*/g, "phase-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Pick the known area named in a free-text location ("Costain, Yaba, Lagos" → "yaba"). */
export function resolveArea(raw: string, known: string[]): string {
  // Locations run most specific first ("Street, Akoka, Yaba, Lagos"), so the first known part wins.
  for (const part of raw.split(",").map((p) => areaSlug(p))) {
    const hit = known.find((k) => part === k || `-${part}-`.includes(`-${k}-`));
    if (hit) return hit;
  }
  return areaSlug(raw);
}

/** Bedrooms from a field or the title: "self contain" → 0, "mini flat" → 1, "3 bedroom" → 3. */
function parseBeds(item: Record<string, any>): number | null {
  if (item.bedrooms != null && !isNaN(Number(item.bedrooms))) return Number(item.bedrooms);
  // The site's own type ("Self contain (single rooms) for rent") is the most reliable, then title and URL.
  const t = `${item.listingPurpose ?? ""} ${item.title ?? ""} ${item.url ?? ""}`.toLowerCase();
  if (/self[\s-]*con(tain|tained)?\b|\bstudio\b/.test(t)) return 0;
  if (/mini[\s-]*flat|room\s*(and|&)\s*parlou?r/.test(t)) return 1;
  const m = t.match(/(\d+)\s*-?\s*bed(room)?s?/);
  return m ? Number(m[1]) : null;
}

/** Map one raw Apify item to a Listing. Field names differ per actor: adjust once sample output is saved. */
const num = (v: unknown): number | null => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function normalize(source: string, item: Record<string, any>, pack: CityPack): Listing {
  const knownAreas = pack.meta.areas.map((a) => a.slug);
  const sourceId = String(item.id ?? item.listingId ?? item.url);
  const phones = [...new Set((Array.isArray(item.phones) ? item.phones : [item.phone ?? item.contactPhone]).map((p: unknown) => normalizePhone(str(p), pack.phone)).filter((p): p is string => !!p))];
  const since = String(item.memberSince ?? "").match(/\b(19|20)\d{2}\b/); // "Member since August 2015 View all…" → 2015
  const agentName = str(item.agentName);
  return {
    id: `${source}:${sourceId}`,
    source,
    url: String(item.url ?? ""),
    title: String(item.title ?? ""),
    text: String(item.description ?? item.text ?? ""),
    area: resolveArea(String(item.location ?? item.area ?? ""), knownAreas),
    beds: parseBeds(item),
    pricePerYear: parsePricePerYear(item.price),
    phone: phones[0] ?? null,
    photos: Array.isArray(item.images) ? item.images.map(String) : [],
    postedAt: item.postedAt ?? item.datePosted ? String(item.postedAt ?? item.datePosted) : null,
    phones,
    whatsapp: normalizePhone(str(item.whatsapp), pack.phone),
    agent: agentName ? { name: agentName, url: str(item.agentUrl), since: since ? Number(since[0]) : null } : null,
    tier: str(item.listingTier),
    photoCount: num(item.photoCount), // the site's own count only: returned images can be a single thumbnail
    baths: num(item.bathrooms),
    kind: str(item.listingPurpose),
  };
}

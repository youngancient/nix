import type { Listing } from "../types.js";

/** "₦2.5m/yr", "N 1,200,000 per annum", "₦150k per month" → yearly naira. */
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

export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("0") && d.length === 11) d = "234" + d.slice(1);
  if (d.length < 10) return null;
  return "+" + d;
}

export function areaSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\bph(ase)?\.?\s*/g, "phase-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Map one raw Apify item to a Listing. Field names differ per actor: adjust once sample output is saved. */
export function normalize(source: string, item: Record<string, any>): Listing {
  const sourceId = String(item.id ?? item.listingId ?? item.url);
  return {
    id: `${source}:${sourceId}`,
    source,
    url: String(item.url ?? ""),
    title: String(item.title ?? ""),
    text: String(item.description ?? item.text ?? ""),
    area: areaSlug(String(item.location ?? item.area ?? "")),
    beds: item.bedrooms != null ? Number(item.bedrooms) : null,
    pricePerYear: parsePricePerYear(item.price),
    phone: normalizePhone(item.phone ?? item.contactPhone),
    photos: Array.isArray(item.images) ? item.images.map(String) : [],
    postedAt: item.postedAt ? String(item.postedAt) : null,
  };
}

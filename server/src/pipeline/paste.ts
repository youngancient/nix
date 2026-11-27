import { createHash } from "node:crypto";
import { runActor } from "../connectors/apify.js";
import type { CityPack } from "../packs/index.js";
import type { Listing } from "../types.js";
import { areaSlug, normalize, normalizePhone, parsePricePerYear } from "./normalize.js";

export class CantRead extends Error {}

export function parseUrl(raw: unknown): URL | null {
  if (typeof raw !== "string" || raw.length > 2048) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/** Fetch one listing page through the pack source that owns the host. */
export async function listingFromUrl(u: URL, pack: CityPack): Promise<Listing> {
  const host = u.hostname.replace(/^www\./, "");
  const source = pack.sources.find((s) => s.hosts.some((h) => host === h || host.endsWith("." + h)));
  if (!source) throw new CantRead(`Nix can't read ${host} yet.`);
  // TODO: confirm each actor accepts a single detail URL like this.
  const items = await runActor(source.actorId, { startUrls: [{ url: u.href }], maxItems: 1 }).catch(() => {
    throw new CantRead(`Couldn't open that ${source.name} page.`);
  });
  if (!items.length) throw new CantRead(`That ${source.name} page came back empty.`);
  return normalize(source.name, { url: u.href, ...items[0] });
}

/** Build a listing from text the user pasted, when the page itself can't be read. */
export function listingFromText(text: string, u: URL | null, pack: CityPack): Listing {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const lower = text.toLowerCase();
  const area = pack.meta.areas.find((a) => lower.includes(a.name.toLowerCase()));
  const beds = text.match(/(\d+)\s*-?\s*(bed|bedroom|br)\b/i);
  const selfCon = /self[\s-]?con(tain)?|studio/i.test(text);
  // Case-sensitive on purpose: a bare "n 2" inside "in 2-bed" must not read as a price.
  const price = text.match(/(?:₦|\bNGN|\bN(?=\s?\d))\s?\d[\d,.]*\s*(?:m|k|million|thousand)?(?:\s*(?:per|\/|a)\s*(?:year|annum|yr|month|mo))?/);
  const phone = text.match(/(\+?234|0)[789][01]\d{8}/);
  return {
    id: `pasted:${createHash("sha1").update(u?.href ?? text).digest("hex").slice(0, 12)}`,
    source: u ? u.hostname.replace(/^www\./, "") : "pasted",
    url: u?.href ?? "",
    title: (lines[0] ?? "Pasted listing").slice(0, 120),
    text: text.slice(0, 8000),
    area: area ? area.slug : areaSlug(""),
    beds: beds ? Number(beds[1]) : selfCon ? 0 : null,
    pricePerYear: price ? parsePricePerYear(price[0].replace(/^(₦|NGN|N)\s?/, "")) : null,
    phone: normalizePhone(phone?.[0]),
    photos: [],
    postedAt: null,
  };
}

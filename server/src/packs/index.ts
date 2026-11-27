import type { Signal, Listing } from "../types.js";
import { lagos } from "./lagos.js";

export interface PhraseRule {
  rule: string;
  patterns: RegExp[];
  weight: number;
  reason: string;
}

/** What the web app needs to speak this city's language: no Lagos assumptions in the UI. */
export interface PackMeta {
  name: string;               // "Lagos"
  locale: string;             // for number/currency formatting, e.g. "en-NG"
  rentPeriod: "year" | "month"; // how rent is usually quoted locally
  areas: { slug: string; name: string }[];
  bedOptions: { beds: number; label: string }[];
  budgetPresets: number[];    // per rentPeriod, in the pack's currency
  mustHaves: string[];
  searchExample: string;
  firstTimer: { viewing: string[]; moveIn: string[]; agreement: string[] };
}

export interface CityPack {
  id: string;
  currency: string;
  meta: PackMeta;
  /** `hosts` lets paste-a-link find the right source for a URL. */
  sources: { name: string; hosts: string[]; actorId: string; buildInput: (area: string, beds: number, maxPrice: number) => unknown }[];
  phraseRules: PhraseRule[];
  /** How far below the area median counts as "too good", e.g. 0.5 = half price. */
  tooCheapRatio: number;
  /** Local norms used by the coach and area guide. */
  norms: string[];
  extraRules?: (l: Listing) => Signal[];
}

export const packs: Record<string, CityPack> = { lagos };

export function getPack(id: string): CityPack {
  const p = packs[id];
  if (!p) throw new Error(`Unknown city pack: ${id}`);
  return p;
}

/** The safe-to-share part of a pack (no regexes, no actor ids). */
export function publicPack(p: CityPack) {
  return { id: p.id, currency: p.currency, norms: p.norms, ...p.meta };
}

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
  areas: { slug: string; name: string; within?: string }[]; // within: parent area slug, so a parent search includes it
  bedOptions: { beds: number; label: string }[];
  budgetPresets: number[];    // per rentPeriod, in the pack's currency
  mustHaves: string[];
  searchExample: string;
  firstTimer: { viewing: string[]; moveIn: string[]; agreement: string[] };
}

/** How phone numbers are written locally, so they can be stored in one international form (E.164, "+<country><number>"). */
export interface PhoneRules {
  countryCode: string;   // "234"
  trunkPrefix: string;   // the local leading digit dropped internationally: "0" in Nigeria, "" where there is none
  nationalDigits: number; // digits after the country code: 10 in Nigeria
  /** Finds a local or international number inside pasted text. */
  pattern: RegExp;
}

export interface CityPack {
  id: string;
  currency: string;
  phone: PhoneRules;
  /**
   * Common places people search that aren't covered areas (slug → nearest covered slugs). Used for the
   * "Closest:" suggestions so they're always the same; places not listed fall back to the parser's guess.
   */
  nearby?: Record<string, string[]>;
  /** IANA time zone, for quiet hours on alert emails. */
  timeZone: string;
  /** Finds a rent amount with its local currency mark in pasted text, e.g. "₦1.2m per annum". */
  pricePattern: RegExp;
  meta: PackMeta;
  /** `hosts` lets paste-a-link find the right source for a URL. */
  sources: { name: string; label: string; hosts: string[]; actorId: string; buildInput: (area: string, beds: number, maxPrice: number) => unknown }[];
  /** Every source the pack knows, including ones without an actor set (sources only lists the wired ones). */
  allSources: { name: string; label: string }[];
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
/** Area → its parent area (Ogba → Ikeja), so a parent search includes the areas inside it. */
export function areaParents(p: CityPack): Record<string, string> {
  return Object.fromEntries(p.meta.areas.filter((a) => a.within).map((a) => [a.slug, a.within!]));
}

export function publicPack(p: CityPack) {
  // Source names → what people call the site. Every source, wired or not, so older listings still read well.
  return { id: p.id, currency: p.currency, norms: p.norms, ...p.meta, sourceLabels: Object.fromEntries(p.allSources.map((s) => [s.name, s.label])) };
}

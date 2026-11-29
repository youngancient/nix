export type Label = "worth_a_look" | "caution" | "nixed";
export interface Listing {
  id: string; source: string; url: string; title: string; text?: string; area: string; beds: number | null; pricePerYear: number | null; photos: string[];
  phone?: string | null; phones?: string[]; whatsapp?: string | null; postedAt?: string | null;
  agent?: { name: string; url: string | null; since: number | null } | null;
  tier?: string | null; photoCount?: number | null; baths?: number | null; kind?: string | null;
}
export interface Signal { rule: string; flag: boolean; trust?: boolean; weight: number; reason: string }
export interface Verdict { listingId: string; probability: number; label: Label; reasons: string[]; signals?: Signal[]; ping?: string; questions?: string[] }
export interface FeedItem { listing: Listing; verdict: Verdict; checkedAt?: string; saved?: boolean }
/** A search the person chose to keep (at most 3), so they can switch back in one tap. */
export interface KeptSearch { id: string; search: Search; keptAt: string }
/** Where the current watcher run is: looking (fetching), checking (judging matches), done. */
/** When nothing fit: what the wanted size really costs, and which sizes the budget really gets. */
export interface Hints { cheapestAtSize?: { price: number; count: number }; sizesInBudget?: { beds: number; count: number }[] }
export interface Progress { state: "looking" | "checking" | "done"; areas: string[]; seen: number; matched: number; at: string; hints?: Hints }
export interface Status {
  hasSearch: boolean;
  sources: number;
  lastRun: { at: string; checked: number; seen: number; failedSources: number } | null;
  progress: Progress | null;
}

export interface Search { city: string; areas: string[]; budgetPerYear: number; beds: number; mustHaves: string[]; firstTimer: boolean }
/** A place Nix can't search: outside the city, or a neighbourhood not on the pack's list (with covered ones nearby). */
export interface UnknownPlace { name: string; outside: boolean; nearest: string[] }
export interface ParsedSearch { search: Partial<Search>; readback: string; missing: ("areas" | "budget" | "beds")[]; unknownPlaces: UnknownPlace[] }

export interface Pack {
  id: string;
  currency: string;
  norms: string[];
  name: string;
  locale: string;
  rentPeriod: "year" | "month";
  areas: { slug: string; name: string; within?: string }[];
  sourceLabels: Record<string, string>;
  bedOptions: { beds: number; label: string }[];
  budgetPresets: number[];
  mustHaves: string[];
  searchExample: string;
  firstTimer: { viewing: string[]; moveIn: string[]; agreement: string[] };
}

export interface AreaTip { text: string; kind: "fact" | "nix_read"; confidence: "high" | "medium" | "low"; source?: { title: string; url: string } }
export interface AreaGuide {
  area: string;
  name: string;
  sections: { topic: "getting_around" | "daily_life" | "safety" | "money"; tips: AreaTip[] }[];
  refreshedAt: string;
}

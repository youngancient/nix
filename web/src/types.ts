export type Label = "worth_a_look" | "caution" | "nixed";
export interface Listing { id: string; source: string; url: string; title: string; text?: string; area: string; beds: number | null; pricePerYear: number | null; photos: string[] }
export interface Signal { rule: string; flag: boolean; weight: number; reason: string }
export interface Verdict { listingId: string; probability: number; label: Label; reasons: string[]; signals?: Signal[]; ping?: string; questions?: string[] }
export interface FeedItem { listing: Listing; verdict: Verdict; checkedAt?: string }
export interface Status { hasSearch: boolean; sources: number; lastRun: { at: string; checked: number; failedSources: number } | null }

export interface Search { city: string; areas: string[]; budgetPerYear: number; beds: number; mustHaves: string[]; firstTimer: boolean }
export interface ParsedSearch { search: Partial<Search>; readback: string; missing: ("areas" | "budget" | "beds")[] }

export interface Pack {
  id: string;
  currency: string;
  norms: string[];
  name: string;
  locale: string;
  rentPeriod: "year" | "month";
  areas: { slug: string; name: string }[];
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

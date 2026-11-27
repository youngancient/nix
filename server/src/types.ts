export type Label = "worth_a_look" | "caution" | "nixed";

export interface Search {
  city: string;            // city pack id, e.g. "lagos"
  areas: string[];
  budgetPerYear: number;   // in the pack's currency
  beds: number;
  mustHaves: string[];
  firstTimer: boolean;
}

export interface Listing {
  id: string;              // `${source}:${sourceId}`
  source: string;
  url: string;
  title: string;
  text: string;
  area: string;            // normalised slug
  beds: number | null;
  pricePerYear: number | null;
  phone: string | null;
  photos: string[];
  postedAt: string | null;
}

export interface Signal {
  rule: string;
  flag: boolean;
  weight: number;          // 0..1, how strongly it points to a scam
  reason: string;
}

export interface Verdict {
  listingId: string;
  probability: number;     // scam probability from Jev
  label: Label;
  reasons: string[];
  signals: Signal[];
  ping?: string;
  questions?: string[];
}

/** One tip in an area guide. Facts carry a source; Nix's own read is labelled as such. */
export interface AreaTip {
  text: string;
  kind: "fact" | "nix_read";
  confidence: "high" | "medium" | "low";
  source?: { title: string; url: string };
}

export interface AreaGuide {
  area: string;            // slug
  name: string;
  sections: { topic: "getting_around" | "daily_life" | "safety" | "money"; tips: AreaTip[] }[];
  refreshedAt: string;
}

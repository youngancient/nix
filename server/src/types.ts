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
  // From the source's detail page when it has one (NPC with fetchDetails). Optional: pasted text has none of these.
  phones?: string[];          // every number listed, in E.164 (+<country code>…) per the pack's PhoneRules; phone is the first
  whatsapp?: string | null;   // normalised, may differ from phones
  agent?: { name: string; url: string | null; since: number | null } | null; // since: year they joined the site
  tier?: string | null;       // paid placement, e.g. "Premium"
  photoCount?: number | null;
  baths?: number | null;
  kind?: string | null;       // the site's own type, e.g. "Self contain (single rooms) for rent"
}

export interface Signal {
  rule: string;
  flag: boolean;
  /** A good sign: when flagged, its weight *lowers* the risk (capped, and never past a strong red flag). */
  trust?: boolean;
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

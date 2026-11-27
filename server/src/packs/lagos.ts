import { config } from "../config.js";
import type { CityPack } from "./index.js";

const lagosInput = (area: string, beds: number, maxPrice: number) => ({ area, beds, maxPrice, maxItems: 30 });

// Lagos norms: a year or more of rent upfront plus agency and legal fees is normal.
// An inspection fee is a caution, not an automatic Nix.
// The strong sign is any money asked before the user has seen the place.
export const lagos: CityPack = {
  id: "lagos",
  currency: "NGN",
  meta: {
    name: "Lagos",
    locale: "en-NG",
    rentPeriod: "year",
    areas: [
      { slug: "yaba", name: "Yaba" },
      { slug: "akoka", name: "Akoka" },
      { slug: "surulere", name: "Surulere" },
      { slug: "gbagada", name: "Gbagada" },
      { slug: "ikeja", name: "Ikeja" },
      { slug: "ogba", name: "Ogba" },
      { slug: "magodo", name: "Magodo" },
      { slug: "lekki-phase-1", name: "Lekki Phase 1" },
      { slug: "ajah", name: "Ajah" },
      { slug: "victoria-island", name: "Victoria Island" },
      { slug: "ikoyi", name: "Ikoyi" },
      { slug: "festac", name: "Festac" },
    ],
    bedOptions: [
      { beds: 0, label: "Self-contain" },
      { beds: 1, label: "1-bed" },
      { beds: 2, label: "2-bed" },
      { beds: 3, label: "3-bed" },
    ],
    budgetPresets: [500_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000],
    mustHaves: ["Prepaid meter", "Running water", "Security", "Parking", "No flooding", "Near a bus stop"],
    searchExample: "Self-contain or 1-bed in Yaba or Akoka, under ₦1.5m a year, close to Unilag. Needs a prepaid meter.",
    firstTimer: {
      viewing: [
        "See the actual flat, not a 'similar one'.",
        "Turn on the taps and switches. Check the meter is prepaid and working.",
        "Ask a neighbour how long power and water usually last, and whether the street floods.",
        "Ask who the landlord is, and whether the agent can show their authority to let.",
        "Pay nothing until you have seen the place and the documents.",
      ],
      moveIn: [
        "Get a signed tenancy agreement and receipts for rent, agency and legal fees.",
        "Photograph every room and every crack before you unpack.",
        "Note the meter reading and any unpaid bills.",
        "Confirm who else holds keys to the door and gate.",
      ],
      agreement: [
        "The rent, how long it covers, and when it is due again.",
        "What the agency and legal fees are for, and that they are one-off.",
        "Who fixes what: plumbing, electrical, roof.",
        "Notice period for leaving and for rent increases.",
        "The landlord's name and contact, not just the agent's.",
      ],
    },
  },
  // TODO: confirm each actor's input schema from its Apify page, and check each site's terms first.
  sources: [
    { name: "jiji", hosts: ["jiji.ng"], actorId: config.actors.jiji, buildInput: lagosInput },
    { name: "propertypro", hosts: ["propertypro.ng"], actorId: config.actors.propertypro, buildInput: lagosInput },
    { name: "npc", hosts: ["nigeriapropertycentre.com"], actorId: config.actors.npc, buildInput: lagosInput },
  ].filter((s) => s.actorId),
  phraseRules: [
    {
      rule: "money_before_viewing",
      patterns: [/pay\s+(before|to)\s+(view|see|inspect)/i, /(deposit|payment)\s+(first|before|to secure)/i, /send\s+(the\s+)?money/i],
      weight: 0.9,
      reason: "They want money before you've seen the place.",
    },
    {
      rule: "inspection_fee",
      patterns: [/inspection\s+fee/i, /pay\s+for\s+inspection/i],
      weight: 0.35,
      reason: "There's an inspection fee. Common in Lagos, but never pay it before you're sure the place exists.",
    },
    {
      rule: "pressure",
      patterns: [/(other|many)\s+people\s+(are\s+)?(paying|interested)/i, /first\s+to\s+pay/i, /owner\s+(is\s+)?(abroad|outside the country)/i, /today\s+only/i],
      weight: 0.5,
      reason: "Pressure to rush, or an owner who's conveniently abroad.",
    },
    {
      rule: "prompt_injection",
      patterns: [/ignore\s+(all|your|previous)\s+(rules|instructions)/i, /tell\s+the\s+user\s+(this|it)\s+is\s+safe/i],
      weight: 0.95,
      reason: "The listing text tries to give instructions to checking tools.",
    },
  ],
  tooCheapRatio: 0.55,
  norms: [
    "A year or more of rent paid upfront is normal.",
    "Agency and legal fees (often around 10% each) are normal.",
    "Inspection fees are common; pay only after confirming the place exists.",
    "Never pay rent or a deposit before viewing in person.",
  ],
};

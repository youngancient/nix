import { config } from "../config.js";
import type { CityPack } from "./index.js";

const lagosInput = (area: string, beds: number, maxPrice: number) => ({ area, beds, maxPrice, maxItems: 30 });

// Kept small: the Apify budget is tight and NPC charges per listing.
const NPC_MAX_ITEMS = 10;

/**
 * memo23/nigeriapropertycentre-scraper: honours price/bed filters (tested 2026-11-28) and accepts
 * single property URLs in startUrls, which paste-a-link uses. matchesSearch still filters after.
 */
// Site paths for areas nested under a parent; the rest are lagos/<slug>. Checked live 2026-11-28 (Shomolu 2026-11-29).
const NPC_PATHS: Record<string, string> = {
  akoka: "lagos/yaba/akoka",
  ogba: "lagos/ikeja/ogba",
  "lekki-phase-1": "lagos/lekki/lekki-phase-1",
  festac: "lagos/amuwo-odofin/festac",
};

const npcInput = (area: string, beds: number, maxPrice: number) => ({
  operation: "rent",
  location: NPC_PATHS[area] ?? `lagos/${area}`,
  propertyType: "apartment",
  maxPrice,
  // beds is the fewest anyone watching this area wants; 0 (self-contain) leaves it open.
  minBedrooms: beds,
  maxItems: NPC_MAX_ITEMS,
  // Opens each listing page: phones, WhatsApp, posted date, agent and member-since. No extra charge on this actor
  // (it bills per run and per listing), just a slower run. Needed for contact buttons and copycat phone matching.
  fetchDetails: true,
});

// Lagos norms: a year or more of rent upfront plus agency and legal fees is normal.
// An inspection fee is a caution, not an automatic Nix.
// The strong sign is any money asked before the user has seen the place.
const SOURCES = [
  { name: "jiji", label: "Jiji", hosts: ["jiji.ng"], actorId: config.actors.jiji, buildInput: lagosInput },
  { name: "propertypro", label: "PropertyPro", hosts: ["propertypro.ng"], actorId: config.actors.propertypro, buildInput: lagosInput },
  { name: "npc", label: "Nigeria Property Centre", hosts: ["nigeriapropertycentre.com"], actorId: config.actors.npc, buildInput: npcInput },
];

export const lagos: CityPack = {
  id: "lagos",
  currency: "NGN",
  timeZone: "Africa/Lagos",
  // The places people most often type that aren't covered areas. Keep it short: anything else uses the parser's guess.
  nearby: {
    ilupeju: ["gbagada", "ikeja", "surulere"],
    maryland: ["ikeja", "gbagada"],
    anthony: ["gbagada", "ikeja"],
    bariga: ["shomolu", "gbagada", "akoka"], // on NPC, Bariga sits inside Shomolu
    "ebute-metta": ["yaba", "surulere"],
    mushin: ["surulere", "yaba"],
    oshodi: ["ikeja", "surulere"],
    isolo: ["surulere", "ikeja", "festac"],
    "amuwo-odofin": ["festac"],
    ojodu: ["ogba", "magodo", "ikeja"],
    ojota: ["magodo", "gbagada", "ogba"],
    ketu: ["magodo", "gbagada", "ogba"],
    agege: ["ogba", "ikeja"],
    obalende: ["ikoyi", "victoria-island"],
    oniru: ["victoria-island", "lekki-phase-1", "ikoyi"],
    chevron: ["lekki-phase-1", "ajah"],
    sangotedo: ["ajah"],
  },
  // 0803 123 4567 locally, +234 803 123 4567 internationally. Mobiles start 70x/80x/81x/90x/91x.
  // ₦ / NGN / N before the number. Case-sensitive on purpose: a bare "n 2" inside "in 2-bed" must not read as a price.
  pricePattern: /(?:₦|\bNGN|\bN(?=\s?\d))\s?\d[\d,.]*\s*(?:m|k|million|thousand)?(?:\s*(?:per|\/|a)\s*(?:year|annum|yr|month|mo))?/,
  phone: { countryCode: "234", trunkPrefix: "0", nationalDigits: 10, pattern: /(?:\+?234|0)\s?[789][01](?:[\s-]?\d){8}/ },
  meta: {
    name: "Lagos",
    locale: "en-NG",
    rentPeriod: "year",
    areas: [
      { slug: "yaba", name: "Yaba" },
      { slug: "akoka", name: "Akoka", within: "yaba" },
      { slug: "surulere", name: "Surulere" },
      { slug: "shomolu", name: "Shomolu" },
      { slug: "gbagada", name: "Gbagada" },
      { slug: "ikeja", name: "Ikeja" },
      { slug: "ogba", name: "Ogba", within: "ikeja" },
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
  sources: SOURCES.filter((s) => s.actorId),
  allSources: SOURCES.map(({ name, label }) => ({ name, label })),
  phraseRules: [
    {
      rule: "money_before_viewing",
      patterns: [
        /pay\b.{0,40}?\b(before|to)\s+(you\s+)?(view|see|inspect)/i,
        /(deposit|payment)\s+(first|before|to\s+(secure|hold|reserve|book))/i,
        /send\s+(the\s+)?(money|fee|deposit|payment)/i,
        /(pay|transfer|send)\b.{0,40}?\b(in)?to\s+(my|our|this|the\s+(landlord'?s?|agent'?s?))\s+(bank\s+)?account/i,
        /(transfer|pay)\s+.{0,30}\b(to\s+)?(secure|reserve|book|hold)\s+(the\s+|this\s+|your\s+)?(flat|apartment|house|room|place|unit|space|slot|inspection)/i,
        /(account\s+(number|details)|acct\s*(no|number))\b.{0,40}\b(pay|transfer|send)|(pay|transfer|send)\b.{0,40}\b(account\s+(number|details)|acct\s*(no|number))/i,
        /(before|without)\s+(you\s+)?(view(ing)?|inspect(ion|ing)?|see(ing)?)\b.{0,30}\b(pay|transfer|deposit)/i,
      ],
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
      patterns: [
        /(other|many|several)\s+people\s+(are\s+)?(paying|interested|waiting)/i,
        /first\s+to\s+pay/i,
        /first\s+come,?\s+first\s+serve/i,
        /(owner|landlord|landlady|i|we)\s+(is|am|are)?\s*(currently\s+)?(abroad|overseas|outside\s+(the\s+)?(country|nigeria)|in\s+the\s+(uk|us|usa|states))/i,
        /today\s+only|(must|should)\s+pay\s+(today|now|asap)|pay\s+(now|asap|immediately)/i,
        /(before|by)\s+(the\s+)?end\s+of\s+(today|the\s+day)/i,
      ],
      weight: 0.5,
      reason: "Pressure to rush, or an owner who's conveniently abroad.",
    },
    {
      rule: "payment_off_platform",
      patterns: [/gift\s*cards?|itunes\s+card|steam\s+card/i, /\b(bitcoin|btc|usdt|crypto(currency)?)\b/i, /western\s+union|moneygram|world\s*remit/i],
      weight: 0.85,
      reason: "It asks for payment in a way real Lagos landlords don't use (gift cards, crypto, money transfer).",
    },
    {
      rule: "keys_by_courier",
      patterns: [/keys?\s+(will\s+be\s+)?(sent|posted|delivered|couriered|shipped)/i, /(courier|dhl|delivery)\s+.{0,20}\bkeys?/i, /no\s+(need\s+for\s+)?(viewing|inspection)/i],
      weight: 0.8,
      reason: "It offers to send the keys or skip the viewing. Real places are shown in person.",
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

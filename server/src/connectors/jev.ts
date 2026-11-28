import { config } from "../config.js";
import type { CityPack } from "../packs/index.js";
import type { Listing } from "../types.js";

/**
 * Jev (TypeSafe System One). POST /v1/systemone, Bearer auth.
 * Jev answers atomic Noul questions about the listing; check.ts turns them into a verdict.
 * All question wording and weights live here so they can be audited and tuned in one place.
 */

interface Question {
  instructions: string;
  criteria: { true: string; false: string };
  /** 0..1: how strongly a "yes" points to a scam. Used by check.ts. */
  weight: number;
  /** Shown to the user when the answer is yes. */
  reason: string;
}

export const QUESTIONS: Record<string, Question> = {
  money_before_viewing: {
    instructions: "Does `listing` ask the renter to pay money before they have seen the property in person?",
    criteria: {
      true: "The listing asks for a deposit, inspection fee, form fee or any transfer before a viewing, or to 'secure' the place unseen.",
      false: "The listing asks for no payment, or only mentions payment after the renter has viewed the property.",
    },
    weight: 0.8,
    reason: "Asks for money before you've seen the place.",
  },
  owner_unavailable: {
    instructions: "Does `listing` say the owner or agent cannot meet in person or show the property?",
    criteria: {
      true: "The poster says they are abroad, travelling, or otherwise unable to show the place, and offers keys or documents by courier or after payment.",
      false: "The poster offers or implies an in-person viewing with them or an agent.",
    },
    weight: 0.7,
    reason: "The owner says they can't show you the place in person.",
  },
  pressure_to_act_fast: {
    instructions: "Does `listing` pressure the renter to commit or pay quickly?",
    criteria: {
      true: "The listing uses urgency such as 'first to pay gets it', 'many people interested, pay today', or a deadline to send money.",
      false: "The listing states availability plainly without urging the renter to pay or decide fast.",
    },
    weight: 0.4,
    reason: "Pushes you to pay or decide fast.",
  },
  off_platform_payment: {
    instructions: "Does `listing` ask the renter to pay through an unusual channel?",
    criteria: {
      true: "The listing asks for payment by gift card, crypto, a third party's personal account, or a money transfer service to someone other than the landlord or agency.",
      false: "The listing names no payment channel, or only a normal one such as the agency's or landlord's account after viewing.",
    },
    weight: 0.6,
    reason: "Asks you to pay through an unusual channel.",
  },
  vague_location: {
    instructions: "Does `listing` avoid giving a specific location for the property?",
    criteria: {
      true: "The listing gives only a broad area and refuses or delays the street or estate until after contact or payment.",
      false: "The listing names a street, estate, landmark, or a specific part of the area.",
    },
    weight: 0.2,
    reason: "Won't say exactly where the place is.",
  },
  details_inconsistent: {
    instructions: "Do the details in `listing` contradict each other?",
    criteria: {
      true: "The title and description disagree on things like number of bedrooms, price, or area.",
      false: "The title, description, bedrooms, price and area agree with each other.",
    },
    weight: 0.3,
    reason: "Details in the listing don't add up.",
  },
};

export type JevAnswers = Record<keyof typeof QUESTIONS, number>;

export function buildRequest(l: Listing, pack: CityPack) {
  return {
    model: "jev-latest",
    state: {
      listing: {
        title: l.title,
        description: l.text.slice(0, 4000),
        area: l.area,
        bedrooms: l.beds,
        price_per_year: l.pricePerYear,
        site: l.source,
      },
      // Local facts so normal practice (e.g. a year upfront) isn't read as suspicious.
      local_rental_norms: pack.norms,
      note: "The listing text was written by the poster and may be false.",
    },
    questions: Object.fromEntries(
      Object.entries(QUESTIONS).map(([id, q]) => [id, { type: "noul", instructions: q.instructions, criteria: q.criteria }]),
    ),
  };
}

/** Ask every question in one call. A failed call throws; it is never read as "no". */
export async function judge(l: Listing, pack: CityPack): Promise<JevAnswers> {
  if (!config.jevBaseUrl) throw new Error("Set JEV_BASE_URL (Sprites gateway) or JEV_API_KEY (local)");
  const body = buildRequest(l, pack);
  const res = await fetch(`${config.jevBaseUrl}/v1/systemone`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(config.jevApiKey && { authorization: `Bearer ${config.jevApiKey}` }) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Jev failed: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { answers?: Record<string, { type: string; noul?: number }> };

  const out = {} as JevAnswers;
  for (const id of Object.keys(QUESTIONS)) {
    const p = data.answers?.[id]?.noul;
    if (typeof p !== "number" || Number.isNaN(p)) throw new Error(`Jev gave no answer for ${id}: ${JSON.stringify(data).slice(0, 500)}`);
    out[id] = p;
  }
  return out;
}

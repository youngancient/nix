/** How a check reads when it came back clean. Flagged checks use the server's own reason. */
const CLEAN: Record<string, string> = {
  money_before_viewing: "Nobody asks for money before a viewing.",
  inspection_fee: "No inspection fee mentioned.",
  pressure: "No pressure to rush or pay today.",
  prompt_injection: "No hidden instructions in the listing text.",
  price_too_good: "The price is in line with similar homes nearby.",
  copycat_phone: "The contact number isn't on other listings.",
  copycat_text: "The text isn't copied from other listings.",
};

export const cleanWords = (rule: string) => CLEAN[rule] ?? null;

import type { Verdict } from "../types";

/** Mirrors the server's verdict thresholds in pipeline/check.ts. */
export const WORTH_A_LOOK_BELOW = 0.3;
export const NIXED_AT = 0.7;
/** A rule weight at or above this is a strong scam sign; below it, a caution (e.g. a Lagos inspection fee). */
const STRONG_WEIGHT = 0.5;

export type Strength = "strong" | "caution";

/** Each reason with how strongly it points to a scam. Reasons from Jev carry no weight, so they follow the verdict. */
export function rankedReasons(v: Verdict): { text: string; strength: Strength }[] {
  return v.reasons.map((text) => {
    const sig = v.signals?.find((s) => s.flag && s.reason === text);
    const strength: Strength = sig ? (sig.weight >= STRONG_WEIGHT ? "strong" : "caution") : v.label === "nixed" ? "strong" : "caution";
    return { text, strength };
  });
}

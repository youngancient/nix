/** How a check reads when it came back clean. Flagged checks use the server's own reason. */
const CLEAN: Record<string, string> = {
  money_before_viewing: "Nobody asks for money before a viewing.",
  inspection_fee: "No inspection fee mentioned.",
  pressure: "No pressure to rush or pay today.",
  prompt_injection: "No hidden instructions in the listing text.",
  price_too_good: "The price is in line with similar homes nearby.",
  copycat_phone: "The contact number isn't on other listings.",
  copycat_text: "The text isn't copied from other listings.",
  new_account: "The agent isn't a brand-new account.",
  few_photos: "It has several photos.",
  whatsapp_mismatch: "The WhatsApp number matches the listed phone.",
  stale_listing: "It was posted recently.",
  payment_off_platform: "No odd payment methods (gift cards, crypto, money transfer).",
  keys_by_courier: "Nobody offers to send the keys instead of showing you round.",
};

export const cleanWords = (rule: string) => CLEAN[rule] ?? null;

/** Everything that reads well: checks that came back clean, plus good signs (a long-standing agent, a paid listing). */
export function goodSigns(signals: { rule: string; flag: boolean; trust?: boolean; reason: string }[]): string[] {
  return signals.flatMap((s) => (s.trust ? (s.flag ? [s.reason] : []) : !s.flag && CLEAN[s.rule] ? [CLEAN[s.rule]] : []));
}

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

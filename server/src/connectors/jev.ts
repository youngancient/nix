import { config } from "../config.js";
import type { Listing, Signal } from "../types.js";

export interface JevResult {
  probability: number;
  reasons: string[];
}

/**
 * Ask Jev for a scam probability. Endpoint per PRD: POST /v1/systemone, model jev-latest.
 * TODO: confirm the request and response shape on day 1, then adjust buildBody/parse.
 */
export async function judge(l: Listing, signals: Signal[]): Promise<JevResult> {
  if (!config.jevBaseUrl) throw new Error("Set JEV_BASE_URL (Sprites gateway) or JEV_API_KEY (local)");
  const res = await fetch(`${config.jevBaseUrl}/v1/systemone`, {
    method: "POST",
    // TODO: confirm Jev's auth header on day 1; Bearer is the assumption.
    headers: { "content-type": "application/json", ...(config.jevApiKey && { authorization: `Bearer ${config.jevApiKey}` }) },
    body: JSON.stringify({
      model: "jev-latest",
      input: {
        task: "Probability that this rental listing is a scam.",
        listing: { title: l.title, text: l.text.slice(0, 2000), area: l.area, beds: l.beds, pricePerYear: l.pricePerYear, source: l.source },
        signals: signals.filter((s) => s.flag).map((s) => ({ rule: s.rule, reason: s.reason })),
      },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Jev failed: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as any;
  return { probability: Number(data.probability ?? data.p ?? 0), reasons: data.reasons ?? [] };
}

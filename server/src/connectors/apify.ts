import { config } from "../config.js";

/** Run an actor synchronously and return its dataset items. The Sprites gateway adds the key; locally, APIFY_TOKEN does. */
export async function runActor(actorId: string, input: unknown): Promise<Record<string, any>[]> {
  if (!config.apifyBaseUrl) throw new Error("Set APIFY_BASE_URL (Sprites gateway) or APIFY_TOKEN (local)");
  const url = `${config.apifyBaseUrl}/v2/acts/${encodeURIComponent(actorId)}/run-sync-get-dataset-items`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(config.apifyToken && { authorization: `Bearer ${config.apifyToken}` }) },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`Apify ${actorId} failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as Record<string, any>[];
}

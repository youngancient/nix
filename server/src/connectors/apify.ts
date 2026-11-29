import { config } from "../config.js";

/** Longest a whole run may take, start to results. A run of 10 listings with details takes well under a minute. */
const RUN_DEADLINE_MS = 5 * 60_000;
/** Spending cap Apify enforces per run, so one bad input can't burn the budget. A normal run costs about $0.015. */
const MAX_CHARGE_USD = 0.1;
const DONE = new Set(["SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"]);

async function apify(path: string, init?: RequestInit): Promise<any> {
  const res = await fetch(`${config.apifyBaseUrl}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(config.apifyToken && { authorization: `Bearer ${config.apifyToken}` }) },
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`Apify ${path.split("?")[0]} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

/**
 * Run an actor and return its dataset items, in three steps: start the run, wait for it, read its dataset.
 * The Sprites Apify connector only allows these endpoints (it rejects run-sync-get-dataset-items with a 403),
 * and Apify's public API supports them too, so local development behaves the same. The gateway adds the key
 * on the Sprite; locally, APIFY_TOKEN does.
 */
export async function runActor(actorId: string, input: unknown): Promise<Record<string, any>[]> {
  if (!config.apifyBaseUrl) throw new Error("Set APIFY_BASE_URL (Sprites gateway) or APIFY_TOKEN (local)");
  const deadline = Date.now() + RUN_DEADLINE_MS;

  let run = (await apify(`/v2/actors/${encodeURIComponent(actorId)}/runs?maxTotalChargeUsd=${MAX_CHARGE_USD}`, { method: "POST", body: JSON.stringify(input) })).data;
  while (!DONE.has(run.status)) {
    if (Date.now() > deadline) throw new Error(`Apify ${actorId} run ${run.id} still ${run.status} after ${RUN_DEADLINE_MS / 60_000} min`);
    // waitForFinish holds the request open up to 60s and returns as soon as the run ends: few calls, no busy polling.
    run = (await apify(`/v2/actor-runs/${encodeURIComponent(run.id)}?waitForFinish=60`)).data;
  }
  if (run.status !== "SUCCEEDED") throw new Error(`Apify ${actorId} run ${run.id} ended ${run.status}`);
  return (await apify(`/v2/datasets/${encodeURIComponent(run.defaultDatasetId)}/items?clean=true`)) as Record<string, any>[];
}

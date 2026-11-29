import type { AreaGuide, FeedItem, KeptSearch, Pack, ParsedSearch, Progress, Status, Search } from "./types";

/** An error the server explained. `message` is written for the user. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    // Only say "JSON" when there is a body: Fastify rejects an empty body sent as application/json with a 400.
    r = await fetch(path, { ...init, headers: { ...(init?.body != null && { "content-type": "application/json" }), ...init?.headers } });
  } catch {
    throw new ApiError(0, "offline", "You seem to be offline. Check your connection and try again.");
  }
  if (r.ok) return r.json() as Promise<T>;
  const body = await r.json().catch(() => null);
  // Session ended (expired or signed out elsewhere): let the app send the person to sign in.
  if (r.status === 401 && body?.error === "signed_out") window.dispatchEvent(new Event("nix:signed-out"));
  // No JSON error body on a 5xx means the dev proxy couldn't reach the API server at all.
  if (!body && r.status >= 500) {
    if (import.meta.env.DEV) console.warn("Nix: the API server isn't answering. Start it with `npm run dev` from the project root.");
    throw new ApiError(r.status, "server_unreachable", "Nix is having trouble right now. Try again in a minute.");
  }
  // Only show messages Nix wrote for people; anything else gets a plain, friendly line.
  const message = typeof body?.message === "string" && typeof body?.error === "string" ? body.message : "Something went wrong on Nix's side. Try again in a minute.";
  throw new ApiError(r.status, body?.error ?? "unknown", message);
}

export const getMe = () => call<{ email: string }>("/api/me");
export const startSignIn = (email: string) => call<{ ok: true }>("/api/auth/start", { method: "POST", body: JSON.stringify({ email }) });
export const verifySignIn = (email: string, code: string) => call<{ email: string }>("/api/auth/verify", { method: "POST", body: JSON.stringify({ email, code }) });
export const signOut = () => call<{ ok: true }>("/api/auth/signout", { method: "POST", body: "{}" });
export const getPacks = () => call<Pack[]>("/api/packs");
export const getSearch = () => call<Search | null>("/api/search");
export const parseSearch = (text: string, city: string) => call<ParsedSearch>("/api/search/parse", { method: "POST", body: JSON.stringify({ text, city }) });
export const saveSearch = (w: Search) => call<Search>("/api/search", { method: "PUT", body: JSON.stringify(w) });
export const requestCity = (city: string) => call<{ ok: true }>("/api/city-request", { method: "POST", body: JSON.stringify({ city }) });
export const getStatus = () => call<Status>("/api/status");
export const getFeed = (view: "current" | "saved" = "current") => call<FeedItem[]>(`/api/feed?view=${view}`);
export const setSaved = (id: string, saved: boolean) =>
  call<{ saved: boolean }>(`/api/listing/${encodeURIComponent(id)}/saved`, { method: "PUT", body: JSON.stringify({ saved }) });
export const getAlerts = () => call<{ on: boolean }>("/api/alerts");
export const setAlerts = (on: boolean) => call<{ on: boolean }>("/api/alerts", { method: "PUT", body: JSON.stringify({ on }) });
export const getKept = () => call<KeptSearch[]>("/api/searches/kept");
export const keepSearch = () => call<KeptSearch[]>("/api/searches/kept", { method: "POST" });
export const unkeepSearch = (id: string) => call<KeptSearch[]>(`/api/searches/kept/${encodeURIComponent(id)}`, { method: "DELETE" });
export const getListing = (id: string) => call<FeedItem>(`/api/listing/${encodeURIComponent(id)}`);
export const getQuestions = (id: string) => call<{ questions: string[] }>(`/api/listing/${encodeURIComponent(id)}/questions`, { method: "POST" });
export const checkLink = (body: { url?: string; text?: string; city: string }) => call<FeedItem>("/api/check", { method: "POST", body: JSON.stringify(body) });
export async function getAreaGuide(slug: string): Promise<AreaGuide | null> {
  try {
    return await call<AreaGuide>(`/api/area/${encodeURIComponent(slug)}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/**
 * Live feed. `onLive(false)` when the connection drops (the browser keeps retrying on its own),
 * `onLive(true)` when it's back, so the screen can say so and catch up on what it missed.
 */
export function streamFeed(
  onItem: (i: FeedItem) => void,
  onLive?: (live: boolean) => void,
  onProgress?: (p: Progress) => void,
): () => void {
  const es = new EventSource("/api/feed/stream");
  let wasDown = false;
  es.onmessage = (e) => onItem(JSON.parse(e.data));
  es.addEventListener("progress", (e) => onProgress?.(JSON.parse((e as MessageEvent).data)));
  es.onerror = () => {
    wasDown = true;
    onLive?.(false);
  };
  es.onopen = () => {
    if (wasDown) onLive?.(true);
    wasDown = false;
  };
  return () => es.close();
}

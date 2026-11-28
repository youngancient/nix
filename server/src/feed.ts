import { EventEmitter } from "node:events";
import type { Listing, Verdict } from "./types.js";
import type { Hints } from "./pipeline/hints.js";

/** A listing reaching one person's feed. The live stream only forwards events for the signed-in user. */
export type FeedEvent = { userId: string; item: { listing: Listing; verdict: Verdict; checkedAt: string; saved: boolean } };
export const feed = new EventEmitter();
feed.setMaxListeners(1000);

/** Where one person's current watcher run is, so the feed can show it instead of a blank page. */
export type Progress = {
  state: "looking" | "checking" | "done";
  areas: string[];
  seen: number;    // listings fetched in their areas
  matched: number; // of those, how many fit the search
  at: string;
  hints?: Hints;   // when nothing fit: what the size costs and what the budget gets
};
export type ProgressEvent = { userId: string; progress: Progress };
export const progressOf = new Map<string, Progress>();

export function setProgress(userId: string, p: Omit<Progress, "at">) {
  const progress = { ...p, at: new Date().toISOString() };
  progressOf.set(userId, progress);
  feed.emit("progress", { userId, progress } satisfies ProgressEvent);
}

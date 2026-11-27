import { EventEmitter } from "node:events";
import type { Listing, Verdict } from "./types.js";

/** A listing reaching one person's feed. The live stream only forwards events for the signed-in user. */
export type FeedEvent = { userId: string; item: { listing: Listing; verdict: Verdict; checkedAt: string } };
export const feed = new EventEmitter();
feed.setMaxListeners(1000);

import "server-only";
import { parseTracker, type TrackerRow } from "@/lib/tracker-parse";

// Open Thread News "Who Is Left" tracker. Used only to PRE-FILL draft results
// for the admin to check; nothing is ever approved or settled from it.
export const TRACKER_URL = "https://openthreadnews.com/tv-film/beast-games-world-champions/beast-games-world-champions-who-is-left/";
export const TRACKER_NAME = "Open Thread News tracker";

/** Fetch and parse, keeping nothing after `watchedThrough`. */
export async function readTracker(watchedThrough: number): Promise<TrackerRow[]> {
  const res = await fetch(TRACKER_URL, {
    cache: "no-store",
    headers: { "user-agent": "Mozilla/5.0 (compatible; watch-party app)" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`The tracker didn't load (HTTP ${res.status}). Try again later or enter results by hand.`);
  return parseTracker(await res.text(), watchedThrough);
}

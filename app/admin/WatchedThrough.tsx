"use client";

import { usePathname } from "next/navigation";
import { SubmitButton } from "@/components/Buttons";
import { setWatchedThrough } from "./economy-actions";

/** Top of every Control Room page: the episode everything is based on. */
export function WatchedThrough({ watched, published }: { watched: number; published: number }) {
  const path = usePathname();
  return (
    <form action={setWatchedThrough} className="card watched stack" style={{ gap: 6, marginBottom: 18 }}>
      <input type="hidden" name="back" value={path} />
      <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <label htmlFor="watched-through" style={{ fontWeight: 800, margin: 0 }}>📺 We&apos;ve watched through Episode</label>
        <input id="watched-through" name="watched_through" type="number" min={published} max={99} defaultValue={watched}
          style={{ width: "5em" }} required />
        <SubmitButton className="secondary" pending="Saving…">Save</SubmitButton>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Results, eliminations and the Journal never go past this episode.
        {published < watched ? ` Episodes ${published + 1}–${watched} are waiting for you in Results.` : " Bump it up after each watch night."}
      </p>
    </form>
  );
}

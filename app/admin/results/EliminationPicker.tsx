"use client";

import { useMemo, useState } from "react";
import { SubmitButton } from "@/components/Buttons";
import { contestantLine } from "@/components/ContestantFace";
import type { Contestant } from "@/lib/types";
import { stageResults } from "../economy-actions";

/** Tick who went out in an episode. Builds the same "number, episode" lines
 *  the text box takes and stages them privately. */
export function EliminationPicker({ contestants, defaultEpisode, minEpisode = 1, maxEpisode = 99 }:
  { contestants: Contestant[]; defaultEpisode: number; minEpisode?: number; maxEpisode?: number }) {
  const [episode, setEpisode] = useState(defaultEpisode);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, "");
    return q
      ? contestants.filter((c) => c.name.toLowerCase().includes(q) || (c.player_name ?? "").toLowerCase().includes(q) || String(c.number ?? "").startsWith(q) || (c.country ?? "").toLowerCase().includes(q))
      : contestants;
  }, [query, contestants]);
  const chosen = contestants.filter((c) => picked.includes(c.id));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const lines = chosen.map((c) => `${c.number ?? c.name}, ${episode}`).join("\n");

  return (
    <form action={stageResults} className="stack" style={{ gap: 10 }}>
      <input type="hidden" name="results" value={lines} />
      <label style={{ maxWidth: 200 }}>
        Went out in episode
        <input type="number" min={minEpisode} max={maxEpisode} value={episode}
          onChange={(e) => setEpisode(Math.min(maxEpisode, Math.max(minEpisode, Math.trunc(Number(e.target.value) || minEpisode))))} />
      </label>
      <input type="search" placeholder="Search name, number or country…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search contestants" />
      {chosen.length > 0 && (
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-live="polite">
          {chosen.map((c) => (
            <button key={c.id} type="button" className="chip" onClick={() => toggle(c.id)} title="Remove">
              {contestantLine(c)} ✕
            </button>
          ))}
        </div>
      )}
      <div className="ticklist" role="group" aria-label="Who went out?">
        {shown.map((c) => (
          <label key={c.id} className={picked.includes(c.id) ? "on" : ""}>
            <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} />
            <span>{contestantLine(c)}</span>
          </label>
        ))}
        {shown.length === 0 && <p className="muted small" style={{ margin: 0 }}>No match for &ldquo;{query}&rdquo;.</p>}
      </div>
      <label>Source<input name="source" placeholder="e.g. Episode 3 broadcast / openthreadnews.com" /></label>
      <div>
        <SubmitButton pending="Saving…" disabled={!chosen.length}>
          {chosen.length ? `Stage ${chosen.length} elimination${chosen.length === 1 ? "" : "s"} for episode ${episode}` : "Tick who went out"}
        </SubmitButton>
      </div>
    </form>
  );
}

"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/Buttons";
import { contestantLabel } from "@/components/ContestantFace";
import type { Contestant } from "@/lib/types";
import { placeSurvival } from "./actions";

export function SurvivalForm({ roundId, contestants, steps, room }: {
  roundId: string;
  contestants: Contestant[];
  steps: number[];
  room: number;
}) {
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  const [wager, setWager] = useState<number | null>(null);
  const q = query.trim().toLowerCase().replace(/^#/, "");
  const shown = q ? contestants.filter((c) => c.name.toLowerCase().includes(q) || String(c.number ?? "").startsWith(q)) : contestants;
  const chosen = contestants.find((c) => c.id === pick);

  return (
    <form action={placeSurvival} className="stack">
      <input type="hidden" name="round_id" value={roundId} />
      <input type="hidden" name="contestant_id" value={pick ?? ""} />
      <input type="hidden" name="wager" value={wager ?? ""} />
      {contestants.length > 12 && (
        <input type="search" placeholder="Search contestants…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search contestants" />
      )}
      <div className="pickgrid" role="group" aria-label="Who survives?">
        {shown.map((c) => (
          <button key={c.id} type="button" aria-pressed={pick === c.id} onClick={() => setPick(c.id)}>
            {contestantLabel(c)}
          </button>
        ))}
      </div>
      <div className="wagers" role="group" aria-label="Your wager">
        {steps.map((w) => (
          <button key={w} type="button" className="wager" aria-pressed={wager === w} disabled={w > room} onClick={() => setWager(w)}>
            {w}
          </button>
        ))}
      </div>
      {chosen && wager && (
        <div className="potential" aria-live="polite">
          <span className="up">Survives: +{wager} BB</span>
          <span className="down">Eliminated: −{wager} BB</span>
        </div>
      )}
      <SubmitButton disabled={!pick || !wager} pending="Consulting the markets…" className="full btn-gold">
        {chosen && wager ? `Bet ${wager} BB that ${chosen.name} survives` : "Pick a contestant and a wager"}
      </SubmitButton>
    </form>
  );
}

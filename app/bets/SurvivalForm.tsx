"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/Buttons";
import { NoSpoilers } from "@/components/NoSpoilers";
import { contestantLabel } from "@/components/ContestantFace";
import type { Contestant } from "@/lib/types";
import { placeGoingHome, placeSurvival } from "./actions";
import { Payout, WagerLabel } from "./Payout";

export function SurvivalForm({ roundId, contestants, steps, room, balance, practice, mode = "survive", pot = 0 }: {
  roundId: string;
  contestants: Contestant[];
  steps: number[];
  room: number;
  balance?: number;
  practice?: boolean;
  /** "home" = Going Home 💀: win if they're eliminated, paid from the round's pool. */
  mode?: "survive" | "home";
  pot?: number;
}) {
  const home = mode === "home";
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  const [wager, setWager] = useState<number | null>(null);
  const q = query.trim().toLowerCase().replace(/^#/, "");
  const shown = q ? contestants.filter((c) => c.name.toLowerCase().includes(q) || (c.player_name ?? "").toLowerCase().includes(q) || String(c.number ?? "").startsWith(q) || (c.country ?? "").toLowerCase().includes(q)) : contestants;
  const chosen = contestants.find((c) => c.id === pick);

  return (
    <form action={home ? placeGoingHome : placeSurvival} className="stack">
      <input type="hidden" name="round_id" value={roundId} />
      <input type="hidden" name="contestant_id" value={pick ?? ""} />
      <input type="hidden" name="wager" value={wager ?? ""} />
      {chosen ? (
        // Once picked, the grid folds away so the choice stays in view.
        <div className="picked" aria-live="polite">
          <span className="picked-check" aria-hidden="true">✓</span>
          <span className="picked-name">
            <span className="small muted">Your pick</span>
            <strong>{contestantLabel(chosen)}</strong>
            {chosen.player_name && <span className="small player-name">{chosen.player_name}</span>}
          </span>
          <button type="button" className="secondary" onClick={() => { setPick(null); setQuery(""); }}>Change</button>
        </div>
      ) : (
        <>
          {contestants.length > 12 && (
            <input type="search" placeholder={`Search ${contestants.length} contestants…`} value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search contestants" />
          )}
          <div className="pickgrid" role="group" aria-label={home ? "Who goes home?" : "Who survives?"}>
            {shown.map((c) => (
              <button key={c.id} type="button" aria-pressed={false} onClick={() => setPick(c.id)}>
                {contestantLabel(c)}
                {c.player_name && <span className="player-name">{c.player_name}</span>}
              </button>
            ))}
            {shown.length === 0 && <p className="muted small" style={{ margin: 0 }}>No contestant matches &ldquo;{query}&rdquo;.</p>}
          </div>
        </>
      )}
      <div className="wagers" role="group" aria-label="Your wager">
        {steps.map((w) => (
          <button key={w} type="button" className="wager" aria-pressed={wager === w} disabled={w > room} onClick={() => setWager(w)}>
            <WagerLabel w={w} pool={home} />
          </button>
        ))}
      </div>
      {chosen && wager && !home && (
        <Payout wager={wager} balance={balance} practice={practice} winLabel={`If ${chosen.name} survives`} loseLabel="If eliminated" />
      )}
      {chosen && wager && home && (
        <div className="payout" aria-live="polite">
          <div className="payout-win">
            <span className="small">If {chosen.name} goes home 💀</span>
            <strong className="up">{pot > 0 ? `up to +${pot.toLocaleString("en-US")} BB` : "stake back"}</strong>
            <span className="small muted">
              {pot > 0 ? `Pool payout: you split the losing stakes with anyone else who picked them${practice ? " (play money)" : ""}.` : "You're first in the pool. The more people bet, the bigger it gets."}
            </span>
          </div>
          <div className="payout-lose small muted">If they survive: −{wager.toLocaleString("en-US")} BB</div>
        </div>
      )}
      <NoSpoilers />
      <SubmitButton disabled={!pick || !wager} pending="Consulting the markets…" className="full btn-gold"
        done="✓ Locked in" doneKey={`${mode}-${roundId}`}>
        {chosen && wager ? (home ? `Bet ${wager} BB that ${chosen.name} goes home 💀` : `Bet ${wager} BB that ${chosen.name} survives`) : "Pick a contestant and a wager"}
      </SubmitButton>
    </form>
  );
}

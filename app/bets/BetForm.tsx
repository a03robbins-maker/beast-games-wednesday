"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/Buttons";
import { NoSpoilers } from "@/components/NoSpoilers";
import { placeBet } from "./actions";
import { Payout, WagerLabel } from "./Payout";

export function BetForm({
  questionId,
  options,
  current,
  available,
  steps,
  balance,
  practice,
}: {
  questionId: string;
  options: string[];
  current: { option: number; wager: number } | null;
  /** Available balance, with this question's current wager already added back. */
  available: number;
  /** Allowed wagers for this market. */
  steps: number[];
  balance?: number;
  practice?: boolean;
}) {
  const [option, setOption] = useState<number | null>(current?.option ?? null);
  const [wager, setWager] = useState<number | null>(current?.wager ?? null);
  const unchanged = current && current.option === option && current.wager === wager;

  return (
    <form action={placeBet} className="stack">
      <input type="hidden" name="question_id" value={questionId} />
      <input type="hidden" name="option" value={option ?? ""} />
      <input type="hidden" name="wager" value={wager ?? ""} />
      <div className="choices" role="group" aria-label="Your answer">
        {options.map((o, i) => (
          <button key={i} type="button" className="choice" aria-pressed={option === i} onClick={() => setOption(i)}>
            {o}
          </button>
        ))}
      </div>
      <div className="wagers" role="group" aria-label="Your wager">
        {steps.map((w) => (
          <button key={w} type="button" className="wager" aria-pressed={wager === w} disabled={w > available}
            onClick={() => setWager(w)} title={w > available ? "Not enough Beast Bucks" : undefined}>
            <WagerLabel w={w} />
          </button>
        ))}
      </div>
      {option !== null && wager !== null && (
        <Payout wager={wager} balance={balance} practice={practice} winLabel={`If “${options[option]}” is right`} loseLabel="If wrong" />
      )}
      <NoSpoilers />
      <SubmitButton disabled={option === null || wager === null || !!unchanged} pending="Consulting the markets…" className="full"
        done="✓ Locked in" doneKey={`bet-${questionId}`}>
        {current ? (unchanged ? "✓ Bet placed" : "Update my bet") : "Confirm bet"}
      </SubmitButton>
    </form>
  );
}

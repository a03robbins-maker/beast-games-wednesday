/** What a bet pays if it wins (even money), with the balance it would leave. */
export function Payout({ wager, balance, practice, winLabel = "If it wins", loseLabel = "If it loses" }: {
  wager: number; balance?: number; practice?: boolean; winLabel?: string; loseLabel?: string;
}) {
  return (
    <div className="payout" aria-live="polite">
      <div className="payout-win">
        <span className="small">{winLabel}</span>
        <strong className="up">+{wager.toLocaleString("en-US")} BB</strong>
        {balance !== undefined && (
          <span className="small muted">
            {practice ? "Would be" : "Balance"} {(balance + wager).toLocaleString("en-US")} BB{practice ? " (play money)" : ""}
          </span>
        )}
      </div>
      <div className="payout-lose small muted">{loseLabel}: −{wager.toLocaleString("en-US")} BB</div>
    </div>
  );
}

/** Wager button content: the stake, and what it wins. */
export function WagerLabel({ w, pool = false }: { w: number; pool?: boolean }) {
  return (<><span>{w}</span><small className="wager-win">{pool ? "BB" : `win +${w}`}</small></>);
}

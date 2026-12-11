import { formatBB } from "@/lib/format";

/** A Beast Bucks amount with a tap-to-explain "?" (no JavaScript needed). */
export function BB({ amount, signed = false, help = true }: { amount: number; signed?: boolean; help?: boolean }) {
  const text = signed && amount > 0 ? `+${formatBB(amount)}` : formatBB(amount);
  return (
    <span className="bb">
      <span className="bb-amount">{text}</span>
      {help && <BBHelp />}
    </span>
  );
}

export function BBHelp() {
  return (
    <details className="bbhelp">
      <summary aria-label="What are Beast Bucks?">?</summary>
      <span className="bbhelp-pop" role="note">
        <strong>Beast Bucks (BB)</strong> are imaginary. Everyone starts with 1,000. Win bets and pick the
        champion to earn more. Highest balance wins. Cash value: $0.00.
        <br />
        <span className="small muted">
          Not to be confused with BB (Benjamin &ldquo;Bibi&rdquo; Netanyahu), who is not involved, has not placed a bet and
          cannot be bailed out by the Federal Reserve of Wednesday.
        </span>{" "}
        <a href="/rules">Full rules</a>
      </span>
    </details>
  );
}

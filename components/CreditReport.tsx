import { outlookFor, ticketLabel, type Profile } from "@/lib/economy";

const bb = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US")} BB`;

/** OFFICIAL BEASTCREDIT REPORT. Templates only, from published data. */
export function CreditReport({ p }: { p: Profile }) {
  const { outlook, quip } = outlookFor(p.rating.code);
  const t = ticketLabel(p.ticket);
  return (
    <div className="report">
      <p className="kicker" style={{ margin: 0 }}>Official BeastCredit™ report · Financial judgment since 2026</p>
      <div className="row" style={{ gap: 10, alignItems: "baseline" }}>
        <span className={`rating r-${p.rating.code}`} style={{ fontSize: "1.3rem" }}>{p.rating.code}</span>
        <strong>{p.rating.title}</strong>
      </div>
      <dl>
        <dt>Net worth</dt><dd>{bb(p.balance)}</dd>
        <dt>Lifetime betting profit</dt><dd className={p.bettingProfit > 0 ? "up" : p.bettingProfit < 0 ? "down" : ""}>{bb(p.bettingProfit)}</dd>
        <dt>Federal bailouts</dt><dd>{p.bailouts}</dd>
        <dt>Government assistance</dt><dd>{bb(p.assistance)}</dd>
        <dt>BeastPay given / received</dt><dd>{p.given} / {p.received} BB</dd>
        <dt>Mega Jackpot ticket</dt><dd>{p.ticket ? `${t.text}${p.ticket.contestant ? ` · ${p.ticket.contestant}` : ""}` : "None"}</dd>
        <dt>Outlook</dt><dd>{outlook}</dd>
      </dl>
      <p style={{ margin: 0 }}><em>{quip}</em></p>
      <p className="fine" style={{ margin: 0 }}>BeastCredit™ is not recognized by any legitimate financial institution.</p>
    </div>
  );
}

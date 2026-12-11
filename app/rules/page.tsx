import { ReplayWelcome } from "@/components/Welcome";
import Link from "next/link";

export const metadata = { title: "How it works" };

const STEPS = [
  { n: 1, icon: "💰", title: "Lock in your Mega Jackpot", body: "Pick the season winner once, for free. Before Episode 1 it's worth 100,000 BB. It shrinks every time an episode is released. No changes, ever." },
  { n: 2, icon: "💸", title: "Bet on survival", body: "Each round, back up to three contestants to survive. Bets are 50–500 BB. Survive: double your stake. Eliminated: lose it." },
  { n: 3, icon: "🍿", title: "Show up", body: "RSVP, bring snacks, scream at the TV. Results publish only after we've watched together." },
  { n: 4, icon: "🏆", title: "Dominate", body: "Highest balance after the finale wins. Ties share the throne." },
];

export default function RulesPage() {
  return (
    <main className="theme-rules narrow stack" style={{ gap: 16, maxWidth: 640 }}>
      <div className="page-head">
        <p className="kicker">The Official Handbook</p>
        <h1>Welcome to the chaos.</h1>
      </div>

      <section className="card card-gold center stack" style={{ justifyItems: "center" }}>
        <span className="muted small" style={{ textTransform: "uppercase", letterSpacing: ".15em", fontWeight: 800 }}>Your starting fortune</span>
        <div className="big-num metal">1,000 BB</div>
        <p className="muted" style={{ margin: 0 }}>Completely imaginary, financially worthless and disproportionately important.</p>
      </section>

      <section className="rule-steps">
        {STEPS.map((s) => (
          <div key={s.n} className="card rule-step">
            <div className="n">{s.n}</div>
            <div>
              <h3>{s.icon} {s.title}</h3>
              <p>{s.body}</p>
            </div>
          </div>
        ))}
      </section>

      <section className="card stack small">
        <strong>💰 The Mega Jackpot</strong>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
          <li>100,000 → 40,000 → 20,000 → 10,000 → 5,000 BB, dropping at each official episode release.</li>
          <li>One ticket per player. It stays locked even if your pick is eliminated.</li>
          <li>Everyone who picked the winner gets their full locked amount.</li>
        </ul>
      </section>

      <section className="card stack small">
        <strong>💸 Betting rounds</strong>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
          <li>Each round covers one or more episodes. A contestant &quot;survives&quot; if they&apos;re still in after the round&apos;s last episode.</li>
          <li>Your round limit is half your balance when the round opens, up to 1,500 BB (rounded down to 50). Survival bets and prop bets share it.</li>
          <li>You can change or cancel bets until betting closes. Unresolvable bets are refunded.</li>
          <li>Jackpot tickets don&apos;t count against your limit.</li>
        </ul>
      </section>

      <section className="card stack small">
        <strong>🏦 The Federal Reserve, BeastCredit™ and BeastPay™</strong>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
          <li>Below 100 BB when a round opens? You&apos;re topped up to exactly 100. Once per round. It goes on your permanent record.</li>
          <li>BeastCredit rates everyone from AAA (5,000+) to F (under 100) after each set of results.</li>
          <li>BeastPay lets you send another player 1 or 2 BB per round. Tap them on the leaderboard.</li>
        </ul>
      </section>

      <div className="center"><ReplayWelcome /></div>

      <section className="card stack small">
        <strong>🍿 Showing up pays</strong>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
          <li>Come to a watch night: +100 BB attendance bonus (🍿 on the leaderboard).</li>
          <li>Bring snacks: +50 BB snack bonus (🥨). The Commissioner confirms both at the party.</li>
          <li>End-of-season awards include Perfect Attendance and The Snack Tycoon.</li>
        </ul>
      </section>

      <section className="card stack small">
        <strong>⚖️ Insider trading policy</strong>
        <p className="muted" style={{ margin: 0 }}>
          Players are prohibited from using advance knowledge of episode outcomes to place wagers. Violators may be investigated by the
          Beast Bucks Securities and Exchange Commission. Imagine cheating for a currency worth absolutely nothing. Embarrassing.
        </p>
      </section>

      <section className="card stack small">
        <strong>The fine print</strong>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
          <li>No real money. No purchases. No store. No power-ups. No mercy.</li>
          <li>Past financial incompetence is not indicative of future financial competence.</li>
        </ul>
      </section>

      <div className="center"><span className="seal">Official<br />cash value<br />$0.00</span></div>
      <p className="fine-print">Beast Bucks are not FDIC insured. Frankly, nothing about this is insured. An alarming amount of infrastructure for a Wednesday night.</p>
      <p className="center"><Link href="/" className="btn btn-gold">Back to the arena</Link></p>
    </main>
  );
}

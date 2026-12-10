import Link from "next/link";

export const metadata = { title: "How it works" };

const STEPS = [
  { n: 1, icon: "👑", title: "Pick your champion", body: "Choose who wins the season before Dec 23. Correct pick: +1,000 BB." },
  { n: 2, icon: "💸", title: "Place your bets", body: "A few questions each week. Bet 50, 100 or 250. Right: win it. Wrong: lose it." },
  { n: 3, icon: "🍿", title: "Show up", body: "Wednesdays. RSVP, bring snacks, scream at the TV." },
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
        <strong>The fine print</strong>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
          <li>Bets lock at their deadline. You can change or withdraw them until then.</li>
          <li>You can&apos;t bet more than you have available.</li>
          <li>Hit 0 BB? The Federal Reserve of Wednesday issues a 100 BB bailout (once a week).</li>
          <li>No real money. No purchases. No store. No power-ups. No mercy.</li>
        </ul>
      </section>

      <div className="center"><span className="seal">Official<br />cash value<br />$0.00</span></div>
      <p className="fine-print">Not FDIC insured. Not recognized by any legitimate financial institution.</p>
      <p className="center"><Link href="/" className="btn btn-gold">Back to the arena</Link></p>
    </main>
  );
}

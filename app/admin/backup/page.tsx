export const metadata = { title: "Backup" };

const CSV_TABLES = [
  ["profiles", "Members"], ["ledger", "BB ledger (every payment)"], ["survival_bets", "Survival bets"],
  ["predictions", "Prop bets"], ["jackpot_tickets", "Mega Jackpot picks"], ["attendance", "RSVPs & snacks"],
  ["contestant_results", "Eliminations"], ["betting_rounds", "Betting rounds"], ["transfers", "Gifts & transfers"],
] as const;

export default function BackupPage() {
  return (
    <section className="stack">
      <div className="card card-gold stack">
        <h2 style={{ margin: 0 }}>💾 Download a backup</h2>
        <p className="muted small" style={{ margin: 0 }}>
          One file with every table: members, balances, bets, picks, results and RSVPs. Do this before
          finale night or any big clean-up, and keep it somewhere private: it has everyone&apos;s email address.
        </p>
        <a className="btn btn-gold" href="/admin/backup/download" download>Download everything (.json)</a>
      </div>
      <div className="card stack">
        <strong>Spreadsheet copies</strong>
        <p className="muted small" style={{ margin: 0 }}>Single tables as .csv, opens in Excel, Numbers or Google Sheets.</p>
        <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0, gap: 6 }}>
          {CSV_TABLES.map(([t, label]) => (
            <li key={t} className="row" style={{ justifyContent: "space-between" }}>
              <span>{label}</span>
              <a className="small" href={`/admin/backup/download?table=${t}&format=csv`} download>Download .csv</a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

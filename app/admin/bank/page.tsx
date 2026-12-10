import { requireAdmin } from "@/lib/auth";
import { getStandings } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import type { LedgerRow, Profile } from "@/lib/types";
import { SubmitButton } from "@/components/Buttons";
import { adjustBalance } from "../actions";

export default async function AdminBank() {
  const { supabase } = await requireAdmin();
  const [standings, { data: ledger }, { data: members }] = await Promise.all([
    getStandings(supabase),
    supabase.from("ledger").select("*").order("created_at", { ascending: false }).limit(200).returns<LedgerRow[]>(),
    supabase.from("profiles").select("id, display_name, email").returns<Pick<Profile, "id" | "display_name" | "email">[]>(),
  ]);
  const who = (id: string | null) => {
    const m = (members ?? []).find((x) => x.id === id);
    return m ? m.display_name || m.email : "—";
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Bank</h1>
      <section className="card card-gold stack">
        <h2>Balance correction</h2>
        <p className="muted small" style={{ margin: 0 }}>Recorded permanently in the audit trail below, with your name and reason.</p>
        <form action={adjustBalance} className="stack">
          <div className="grid">
            <label>
              Member
              <select name="user_id" required defaultValue="">
                <option value="" disabled>Choose…</option>
                {standings.map((s) => <option key={s.user_id} value={s.user_id}>{s.display_name} ({s.balance.toLocaleString("en-US")} BB)</option>)}
              </select>
            </label>
            <label>Amount (negative to deduct)<input name="amount" type="number" step={1} min={-100000} max={100000} required /></label>
          </div>
          <label>Reason<input name="note" required minLength={3} maxLength={200} placeholder="e.g. Settled a disputed bet in their favor" /></label>
          <div><SubmitButton confirm="Apply this balance correction?" pending="Posting…">Apply correction</SubmitButton></div>
        </form>
      </section>

      <section className="card" style={{ overflowX: "auto" }}>
        <h2>Audit trail (latest 200)</h2>
        <table>
          <thead><tr><th>When</th><th>Member</th><th>Type</th><th>Amount</th><th>Note / by</th></tr></thead>
          <tbody>
            {(ledger ?? []).map((l) => (
              <tr key={l.id}>
                <td className="small">{formatDateTime(l.created_at)}</td>
                <td>{who(l.user_id)}</td>
                <td>{l.kind}</td>
                <td className={l.amount > 0 ? "up" : "down"}>{l.amount > 0 ? "+" : ""}{l.amount.toLocaleString("en-US")}</td>
                <td className="small">{l.note ?? ""}{l.created_by ? ` (by ${who(l.created_by)})` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { formatDateTime, toLocalInput } from "@/lib/format";
import type { Contestant } from "@/lib/types";
import { SubmitButton } from "@/components/Buttons";
import { declareChampion, saveSettings } from "../actions";

export default async function AdminSeason() {
  const { supabase } = await requireAdmin();
  const [settings, { data: cs }] = await Promise.all([
    getSettings(supabase),
    supabase.from("contestants").select("*").order("number").returns<Contestant[]>(),
  ]);
  const locked = new Date(settings.champion_locks_at).getTime() <= Date.now();
  const winner = (cs ?? []).find((c) => c.id === settings.winner_contestant_id);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Season &amp; champion</h1>
      <form action={saveSettings} className="card stack">
        <h2>Settings</h2>
        <label>
          Champion picks lock (Central Time)
          <input type="datetime-local" name="champion_locks_at" required defaultValue={toLocalInput(settings.champion_locks_at)} />
        </label>
        <label>
          Official trailer (YouTube link)
          <input name="trailer_url" type="url" pattern="https://.*" defaultValue={settings.trailer_url ?? ""} placeholder="https://www.youtube.com/watch?v=…" />
        </label>
        <div><SubmitButton pending="Saving…">Save settings</SubmitButton></div>
      </form>

      <section className="card card-gold stack">
        <h2>Declare the season champion</h2>
        {winner ? (
          <p style={{ margin: 0 }}>
            👑 <strong>#{winner.number} {winner.name}</strong> was declared champion {formatDateTime(settings.winner_declared_at!)}.
            Everyone who picked them received 1,000 BB. This can&apos;t be changed.
          </p>
        ) : !locked ? (
          <p className="muted" style={{ margin: 0 }}>Available after champion picks lock ({formatDateTime(settings.champion_locks_at)}).</p>
        ) : (
          <form action={declareChampion} className="stack">
            <label>
              Winner
              <select name="contestant_id" required defaultValue="">
                <option value="" disabled>Choose…</option>
                {(cs ?? []).map((c) => <option key={c.id} value={c.id}>#{c.number} {c.name}{c.eliminated ? " (eliminated)" : ""}</option>)}
              </select>
            </label>
            <SubmitButton className="btn-gold" confirm="Declare this champion? Bonuses pay out immediately and this can only happen once." pending="Crowning…">
              Crown the champion
            </SubmitButton>
          </form>
        )}
      </section>
    </div>
  );
}

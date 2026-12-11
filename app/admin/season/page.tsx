import { requireAdmin } from "@/lib/auth";
import { getSettings, getTiers } from "@/lib/data";
import { formatDateTime, toLocalInput } from "@/lib/format";
import { SubmitButton } from "@/components/Buttons";
import { saveTier, saveWagerDefaults } from "../economy-actions";

export default async function AdminSeason() {
  const { supabase } = await requireAdmin();
  const [settings, tiers, { count: tickets }] = await Promise.all([
    getSettings(supabase),
    getTiers(supabase),
    supabase.from("jackpot_tickets").select("*", { count: "exact", head: true }),
  ]);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Season settings</h1>

      <section className="card stack">
        <h2>Mega Jackpot deadlines</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Each tier closes when the next episode is officially released (Central Time). Set these to the real release times; they don&apos;t follow
          watch parties. {tickets ?? 0} ticket{tickets === 1 ? "" : "s"} locked. Locked tickets never change.
        </p>
        {tiers.map((t) => (
          <form key={t.tier} action={saveTier} className="row" style={{ flexWrap: "wrap", alignItems: "end" }}>
            <input type="hidden" name="tier" value={t.tier} />
            <label style={{ flex: 1, minWidth: 150 }}>Tier {t.tier}<input name="title" defaultValue={t.title} maxLength={40} /></label>
            <label style={{ width: 120 }}>BB<input name="amount" type="number" min={1} max={100000} defaultValue={t.amount} /></label>
            <label style={{ width: 220 }}>Closes<input name="closes_at" type="datetime-local" defaultValue={toLocalInput(t.closes_at)} /></label>
            <SubmitButton className="secondary">Save</SubmitButton>
            <span className="small muted" style={{ width: "100%" }}>{new Date(t.closes_at).getTime() <= Date.now() ? "Closed" : `Open until ${formatDateTime(t.closes_at)}`}</span>
          </form>
        ))}
      </section>

      <form action={saveWagerDefaults} className="card stack">
        <h2>Wager limits for future rounds</h2>
        <p className="small muted" style={{ margin: 0 }}>Rounds keep the limits they were created with. Changes apply to rounds you create after saving.</p>
        <div className="grid">
          <label>Round limit (% of balance)<input name="allowance_pct" type="number" min={1} max={100} defaultValue={settings.allowance_pct ?? 50} /></label>
          <label>Round limit cap (BB)<input name="allowance_cap" type="number" min={50} max={100000} defaultValue={settings.allowance_cap ?? 1500} /></label>
          <label>Minimum bet<input name="wager_min" type="number" min={1} defaultValue={settings.wager_min ?? 50} /></label>
          <label>Maximum bet<input name="wager_max" type="number" min={1} defaultValue={settings.wager_max ?? 500} /></label>
          <label>Bet step<input name="wager_step" type="number" min={1} defaultValue={settings.wager_step ?? 50} /></label>
          <label>Attendance bonus (BB per night)<input name="attendance_bonus" type="number" min={0} max={10000} defaultValue={settings.attendance_bonus ?? 100} /></label>
          <label>Snack bonus (BB per night)<input name="snack_bonus" type="number" min={0} max={10000} defaultValue={settings.snack_bonus ?? 50} /></label>
        </div>
        <p className="small muted" style={{ margin: 0 }}>Bonus changes apply to people you tick from now on; bonuses already paid keep their amount.</p>
        <label>
          Official trailer (YouTube link)
          <input name="trailer_url" type="url" pattern="https://.*" defaultValue={settings.trailer_url ?? ""} placeholder="https://www.youtube.com/watch?v=…" />
        </label>
        <p className="small muted" style={{ margin: 0 }}>Bailout floor: {settings.bailout_floor ?? 100} BB · BeastPay limit: {settings.transfer_limit ?? 2} BB per round · Cash value: $0.00</p>
        <div><SubmitButton pending="Saving…">Save</SubmitButton></div>
      </form>
    </div>
  );
}

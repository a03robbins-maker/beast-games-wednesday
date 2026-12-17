import { requireAdmin } from "@/lib/auth";
import { getSettings, getTiers } from "@/lib/data";
import { formatDateTime, toLocalInput } from "@/lib/format";
import { SubmitButton } from "@/components/Buttons";
import { saveBreak, saveTier, saveWagerDefaults } from "../economy-actions";

export default async function AdminSeason() {
  const { supabase } = await requireAdmin();
  const [settings, tiers, { count: tickets }] = await Promise.all([
    getSettings(supabase),
    getTiers(supabase),
    supabase.from("jackpot_tickets").select("*", { count: "exact", head: true }),
  ]);
  const { data: tierLog } = await supabase.from("jackpot_tier_log").select("*").order("changed_at", { ascending: false }).limit(10)
    .returns<{ id: number; tier: number; old_closes_at: string | null; new_closes_at: string | null; old_amount: number | null; new_amount: number | null; changed_at: string }[]>();

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Season settings</h1>

      <section className="card stack">
        <h2>Mega Jackpot deadlines</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Central Time. Deadlines must run in tier order (a tier can&apos;t close after the next one); the database refuses anything else.
          {" "}{tickets ?? 0} ticket{tickets === 1 ? "" : "s"} locked. Locked tickets never change.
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

      {(tierLog ?? []).length > 0 && (
        <details className="card">
          <summary>Deadline change log</summary>
          <ul className="small" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            {(tierLog ?? []).map((l) => (
              <li key={l.id}>
                {formatDateTime(l.changed_at)}: Tier {l.tier}
                {l.old_closes_at !== l.new_closes_at && <> closes {l.old_closes_at ? formatDateTime(l.old_closes_at) : "—"} → {l.new_closes_at ? formatDateTime(l.new_closes_at) : "—"}</>}
                {l.old_amount !== l.new_amount && <> · {l.old_amount} → {l.new_amount} BB</>}
              </li>
            ))}
          </ul>
        </details>
      )}

      <form action={saveBreak} className="card stack">
        <h2>🎄 Break week</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Between &ldquo;Starts&rdquo; and &ldquo;Betting resumes&rdquo; nobody can bet and the Federal Reserve pays no bailouts. The home page shows the banner
          until &ldquo;Back on&rdquo;. Leave blank for no break.
        </p>
        <label>Banner<input name="break_label" defaultValue={settings.break_label ?? "🎄 Christmas break — back Dec 30"} maxLength={80} /></label>
        <div className="grid">
          <label>Starts<input type="datetime-local" name="break_starts_at" defaultValue={settings.break_starts_at ? toLocalInput(settings.break_starts_at) : ""} /></label>
          <label>Betting resumes<input type="datetime-local" name="break_ends_at" defaultValue={settings.break_ends_at ? toLocalInput(settings.break_ends_at) : ""} /></label>
          <label>Back on (banner ends)<input type="datetime-local" name="break_back_at" defaultValue={settings.break_back_at ? toLocalInput(settings.break_back_at) : ""} /></label>
        </div>
        <div><SubmitButton className="secondary">Save break</SubmitButton></div>
      </form>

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

import { requireAdmin } from "@/lib/auth";
import { getEvents, getRounds, getSettings, roundAccepting } from "@/lib/data";
import { formatEpisodes } from "@/lib/economy";
import { formatDateTime, toLocalInput } from "@/lib/format";
import type { Question, Round, WatchEvent } from "@/lib/types";
import { SubmitButton } from "@/components/Buttons";
import { closeNow, deleteRound, openNow, postSpoilerFraud, saveRound, sendReminder, setPaused, settlePractice, voidRound } from "../economy-actions";
import { emailConfigured } from "@/lib/email";
import { nonBettors } from "@/lib/reminders";

function RoundForm({ r, events, suggestion }: { r?: Round; events: WatchEvent[]; suggestion?: { name: string; episodes: string } }) {
  return (
    <form action={saveRound} className="stack">
      {r && <input type="hidden" name="id" value={r.id} />}
      <div className="grid">
        <label>Name<input name="name" required maxLength={80} defaultValue={r?.name ?? suggestion?.name} placeholder="Round 1" /></label>
        {!r?.practice && (
          <label>Episodes (e.g. 1-3 or 4, 5{r ? "" : "; blank for practice"})<input name="episodes" required={!!r} defaultValue={r ? r.episodes.join(", ") : suggestion?.episodes} /></label>
        )}
        <label>
          Watch party
          <select name="event_id" defaultValue={r?.event_id ?? ""}>
            <option value="">— none —</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.title}{e.cancelled ? " (cancelled)" : ""}</option>)}
          </select>
        </label>
        <label>Opens (CT, blank = not scheduled)<input type="datetime-local" name="opens_at" defaultValue={r?.opens_at ? toLocalInput(r.opens_at) : ""} /></label>
        <label>Closes (CT, blank = until you close it)<input type="datetime-local" name="closes_at" defaultValue={r?.closes_at ? toLocalInput(r.closes_at) : ""} /></label>
        <label className="row" style={{ gap: 8, alignItems: "center" }}>
          <input type="checkbox" name="survival_enabled" defaultChecked={r?.survival_enabled ?? true} style={{ width: "auto" }} /> Survival bets
        </label>
        {!r?.practice && (
          <label className="row" style={{ gap: 8, alignItems: "flex-start", flexWrap: "nowrap" }}>
            <input type="checkbox" name="is_finale" defaultChecked={r?.is_finale ?? false} style={{ width: "auto", marginTop: 4 }} />
            <span>🏆 Finale round: approving it reveals every Mega Jackpot pick.</span>
          </label>
        )}
        {!r && (
          <label className="row" style={{ gap: 8, alignItems: "flex-start", flexWrap: "nowrap" }}>
            <input type="checkbox" name="practice" style={{ width: "auto", marginTop: 4 }} />
            <span>🎓 Practice round: plays exactly like a real round, but with play money. Balances never change.</span>
          </label>
        )}
      </div>
      <div><SubmitButton pending="Saving…">{r ? "Save round" : "Create round"}</SubmitButton></div>
    </form>
  );
}

export default async function AdminRounds() {
  const { supabase } = await requireAdmin();
  const now = Date.now();
  const [rounds, events, settings, { data: counts }, { data: roundQs }, { data: preds }, { data: people }] = await Promise.all([
    getRounds(supabase),
    getEvents(supabase),
    getSettings(supabase),
    supabase.from("survival_bets").select("round_id, outcome, contestant_id"),
    supabase.from("questions").select("*").not("round_id", "is", null).returns<Question[]>(),
    supabase.from("predictions").select("question_id, outcome"),
    supabase.from("contestants").select("id, number, name"),
  ]);
  const { data: members } = await supabase.from("profiles").select("id, display_name, email").is("removed_at", null).order("display_name");
  const openIds = rounds.filter((r) => r.status === "open").map((r) => r.id);
  const waiting = new Map(await Promise.all(openIds.map(async (id) => [id, (await nonBettors(supabase, id)).length] as const)));
  const canEmail = emailConfigured();
  const propsOf = (id: string) => (roundQs ?? []).filter((q) => q.round_id === id);
  const propBets = (qid: string) => (preds ?? []).filter((p) => p.question_id === qid && p.outcome !== "void").length;
  type Picked = { id: string; number: number | null; name: string; n: number };
  const pickedIn = (id: string): Picked[] => {
    const m = new Map<string, Picked>();
    for (const b of counts ?? []) {
      if (b.round_id !== id || b.outcome === "void") continue;
      const c = (people ?? []).find((x) => x.id === b.contestant_id);
      const cur = m.get(b.contestant_id) ?? { id: b.contestant_id, number: c?.number ?? null, name: c?.name ?? "Unknown", n: 0 };
      cur.n++; m.set(b.contestant_id, cur);
    }
    return [...m.values()].sort((a, b) => (a.number ?? 9999) - (b.number ?? 9999));
  };
  const bets = (id: string) => (counts ?? []).filter((b) => b.round_id === id && b.outcome !== "void").length;
  const real = rounds.filter((r) => r.status !== "void" && !r.practice);
  const lastEp = Math.max(0, ...real.flatMap((r) => r.episodes));
  const suggestion = { name: `Round ${real.length + 1}`, episodes: String(lastEp + 1) };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Betting rounds</h1>
      <p className="muted" style={{ margin: 0 }}>
        A round covers one or more episodes. Open it before the party, close it when the episodes start (or leave it open — honor system).
        New rounds use: bets {settings.wager_min}–{settings.wager_max} BB in steps of {settings.wager_step}, limit {settings.allowance_pct}% of balance up to {settings.allowance_cap} BB.
      </p>
      {rounds.filter((r) => r.status === "open").map((r) => {
        const accepting = roundAccepting(r, now);
        const n = bets(r.id);
        return (
          <section key={r.id} className={`card stack ${accepting ? "card-gold" : ""}`}>
            <div className="row between">
              <strong>{r.name}{r.practice ? <span className="badge" style={{ marginLeft: 8 }}>PRACTICE · play money</span> : <> · {formatEpisodes(r.episodes)}</>}</strong>
              <span className={`badge ${accepting ? "good" : r.paused ? "bad" : ""}`}>
                {accepting ? "OPEN" : r.paused ? "PAUSED" : !r.opens_at || new Date(r.opens_at).getTime() > now ? "Scheduled" : "Closed"}
              </span>
            </div>
            <span className="small muted">
              Opens {r.opens_at ? formatDateTime(r.opens_at) : "— not scheduled"} · Closes {r.closes_at ? formatDateTime(r.closes_at) : "— when you close it"} · {n} survival bet{n === 1 ? "" : "s"}
              {!r.survival_enabled && " · survival markets off"}
            </span>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {!accepting && (
                <form action={openNow}><input type="hidden" name="id" value={r.id} /><SubmitButton className="btn-gold" pending="Opening…">▶ Open now</SubmitButton></form>
              )}
              {accepting && (
                <form action={closeNow}><input type="hidden" name="id" value={r.id} /><SubmitButton className="danger" pending="Closing…">■ Close now</SubmitButton></form>
              )}
              <form action={setPaused}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="paused" value={String(!r.paused)} />
                <SubmitButton className="secondary">{r.paused ? "Resume" : "Pause"}</SubmitButton>
              </form>
              <form action={voidRound}>
                <input type="hidden" name="id" value={r.id} />
                <SubmitButton className="secondary" confirm={`Void ${r.name}? Every bet in it is refunded. This can't be undone.`}>Void &amp; refund</SubmitButton>
              </form>
              {n === 0 && (
                <form action={deleteRound}><input type="hidden" name="id" value={r.id} /><SubmitButton className="link" confirm={`Delete ${r.name}?`}>Delete</SubmitButton></form>
              )}
            </div>
            {accepting && (
              <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <form action={sendReminder}>
                  <input type="hidden" name="id" value={r.id} />
                  <SubmitButton className="secondary" pending="Sending…" disabled={!canEmail || !waiting.get(r.id)}
                    confirm={`Email ${waiting.get(r.id)} member(s) who haven't bet yet?`}>
                    📧 Remind {waiting.get(r.id) ?? 0} who haven&apos;t bet
                  </SubmitButton>
                </form>
                <span className="small muted">
                  {!canEmail ? "Email isn't set up yet (see README)." : r.reminded_at ? `Last sent ${formatDateTime(r.reminded_at)}` : ""}
                </span>
              </div>
            )}
            {r.practice && (
              <form action={settlePractice} className="stack" style={{ gap: 10 }}>
                <input type="hidden" name="id" value={r.id} />
                <strong className="small">Finish the practice round</strong>
                <span className="small muted">
                  Works like approving real results, with play money: pick who&apos;s &ldquo;out&rdquo; in the practice and answer the props.
                  Real contestants and balances are never touched.
                </span>
                {pickedIn(r.id).length > 0 ? (
                  <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
                    <legend className="small"><strong>Who&apos;s out?</strong> (only contestants someone bet on)</legend>
                    {pickedIn(r.id).map((c) => (
                      <label key={c.id} className="row" style={{ gap: 8, flexWrap: "nowrap", alignItems: "center" }}>
                        <input type="checkbox" name={`out:${c.id}`} style={{ width: "auto" }} />
                        <span>{c.number !== null ? `#${c.number} ` : ""}{c.name} <span className="small muted">· {c.n} bet{c.n === 1 ? "" : "s"}</span></span>
                      </label>
                    ))}
                  </fieldset>
                ) : <span className="small muted">No survival bets yet.</span>}
                {propsOf(r.id).length === 0 ? (
                  <span className="small muted">
                    No prop questions. Add some under <a href="/admin/questions">Prop bets</a> and choose &ldquo;{r.name}&rdquo;.
                  </span>
                ) : propsOf(r.id).map((q) => (
                  <label key={q.id}>
                    {q.prompt} <span className="small muted">· {propBets(q.id)} bet{propBets(q.id) === 1 ? "" : "s"}</span>
                    {q.status === "open" ? (
                      <select name={`prop:${q.id}`} defaultValue="">
                        <option value="">— no answer (refund) —</option>
                        {q.options.map((o, i) => <option key={i} value={i}>{o}</option>)}
                        <option value="void">Void (refund everyone)</option>
                      </select>
                    ) : <span className="small muted"> — {q.status === "void" ? "voided" : `answer: ${q.options[q.correct_option ?? 0]}`}</span>}
                  </label>
                ))}
                <div>
                  <SubmitButton className="btn-gold" pending="Settling…" confirm={`Finish ${r.name}? Betting closes and everyone sees how they would have done. No real Beast Bucks move.`}>
                    Finish practice round
                  </SubmitButton>
                </div>
              </form>
            )}
            <details>
              <summary className="small muted">Edit schedule, episodes or party</summary>
              <div style={{ marginTop: 8 }}><RoundForm r={r} events={events} /></div>
              {n > 0 && <p className="small muted">Episodes can&apos;t change once people have bet. Void &amp; refund instead.</p>}
            </details>
          </section>
        );
      })}

      <form action={postSpoilerFraud} className="card stack">
        <h2>🚨 Spoiler fraud</h2>
        <p className="small muted" style={{ margin: 0 }}>Caught someone watching ahead? Posts &ldquo;🚨 SPOILER FRAUD INVESTIGATION OPENED.&rdquo; to the feed.</p>
        <div className="row">
          <select name="user_id" defaultValue="" style={{ flex: 1 }}>
            <option value="">Nobody named (just a warning)</option>
            {(members ?? []).map((m) => <option key={m.id} value={m.id}>{m.display_name || m.email.split("@")[0]}</option>)}
          </select>
          <SubmitButton className="danger" confirm="Post a spoiler fraud alert to the feed?">Open investigation</SubmitButton>
        </div>
      </form>

      <section className="card stack">
        <h2>Create a round</h2>
        <RoundForm events={events} suggestion={suggestion} />
      </section>

      {rounds.some((r) => r.status !== "open") && (
        <section className="card stack">
          <h2>History</h2>
          {rounds.filter((r) => r.status !== "open").map((r) => (
            <div key={r.id} className="row between small">
              <span>{r.name} · {r.practice ? "Practice" : formatEpisodes(r.episodes)}</span>
              <span className="muted">{r.status === "void" ? "Voided" : `Settled ${r.settled_at ? formatDateTime(r.settled_at) : ""}`} · {bets(r.id)} bets</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

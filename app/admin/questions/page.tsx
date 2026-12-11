import { requireAdmin } from "@/lib/auth";
import { getEvents, getRounds, roundAccepting } from "@/lib/data";
import { formatDateTime, toLocalInput } from "@/lib/format";
import { pickNextEvent } from "@/lib/season";
import type { Prediction, Question, Round, WatchEvent } from "@/lib/types";
import { SubmitButton } from "@/components/Buttons";
import { deleteQuestion, resolveQuestion, saveQuestion } from "../actions";

function QuestionForm({ q, events, rounds, defaultEvent }: { q?: Question; events: WatchEvent[]; rounds: Round[]; defaultEvent?: WatchEvent | null }) {
  const open = rounds.filter((r) => r.status === "open");
  return (
    <form action={saveQuestion} className="stack">
      {q && <input type="hidden" name="id" value={q.id} />}
      <label>Question<input name="prompt" required minLength={3} maxLength={200} defaultValue={q?.prompt} placeholder="Who gets eliminated first tonight?" /></label>
      <label>
        Answers (one per line, 2–6)
        <textarea name="options" required defaultValue={q?.options.join("\n")} placeholder={"Yes\nNo"} />
      </label>
      <div className="grid">
        <label>
          Betting round (uses its window and limits)
          <select name="round_id" defaultValue={q ? q.round_id ?? "" : open[0]?.id ?? ""}>
            <option value="">— none: stand-alone with its own deadline —</option>
            {open.map((r) => <option key={r.id} value={r.id}>{r.name}{r.practice ? " (practice)" : ""}</option>)}
          </select>
        </label>
        <label>
          Week
          <select name="event_id" defaultValue={q?.event_id ?? defaultEvent?.id ?? ""}>
            <option value="">— none —</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
        </label>
        <label>
          Stand-alone deadline (CT, ignored for round props)
          <input type="datetime-local" name="locks_at"
            defaultValue={q && !q.round_id ? toLocalInput(q.locks_at) : undefined} />
        </label>
      </div>
      <div><SubmitButton pending="Saving…">{q ? "Save changes" : "Create question"}</SubmitButton></div>
    </form>
  );
}

export default async function AdminQuestions() {
  const { supabase } = await requireAdmin();
  const now = Date.now();
  const [events, rounds, { data: qs }, { data: preds }] = await Promise.all([
    getEvents(supabase),
    getRounds(supabase),
    supabase.from("questions").select("*").order("locks_at", { ascending: false }).returns<Question[]>(),
    supabase.from("predictions").select("question_id, option_index, wager").returns<Pick<Prediction, "question_id" | "option_index" | "wager">[]>(),
  ]);
  const questions = qs ?? [];
  const next = pickNextEvent(events, now);
  const betsOn = (id: string) => (preds ?? []).filter((p) => p.question_id === id);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Prop bets (optional)</h1>
      <p className="muted" style={{ margin: 0 }}>
        Optional extra markets. Survival bets run the game on their own; add a prop only when you have a fun one. Round props share
        the round&apos;s betting window and limits. Props are normally settled on the Results page with everything else; you can also settle one here.
      </p>

      <section className="card card-gold">
        <h2>New question</h2>
        <QuestionForm events={events} rounds={rounds} defaultEvent={next} />
      </section>

      {questions.map((q) => {
        const bets = betsOn(q.id);
        const round = rounds.find((r) => r.id === q.round_id);
        const locked = round ? !roundAccepting(round, now) && !!round.opens_at && new Date(round.opens_at).getTime() <= now
          : new Date(q.locks_at).getTime() <= now;
        const ev = events.find((e) => e.id === q.event_id);
        return (
          <section key={q.id} className="card stack">
            <div className="row between">
              <strong>{q.prompt}</strong>
              <span className={`badge ${q.status === "open" ? (locked ? "gold" : "good") : ""}`}>
                {q.status === "open" ? (locked ? "Needs settling" : "Open") : q.status}
              </span>
            </div>
            <div className="small muted">
              {round ? round.name : `${ev?.title ?? "No week"} · closes ${formatDateTime(q.locks_at)}`} · {bets.length} bets ·{" "}
              {bets.reduce((n, b) => n + b.wager, 0).toLocaleString("en-US")} BB on the line
            </div>
            <div className="small">
              {q.options.map((o, i) => (
                <span key={i} className="badge" style={{ marginRight: 6 }}>
                  {q.correct_option === i ? "✅ " : ""}{o}: {bets.filter((b) => b.option_index === i).length}
                </span>
              ))}
            </div>

            {q.status === "open" && locked && (
              <form action={resolveQuestion} className="stack">
                <input type="hidden" name="id" value={q.id} />
                <label>
                  Correct answer
                  <select name="correct" required defaultValue="">
                    <option value="" disabled>Choose…</option>
                    {q.options.map((o, i) => <option key={i} value={i}>{o}</option>)}
                    <option value="void">Void (refund everyone)</option>
                  </select>
                </label>
                <SubmitButton confirm="Settle this question? Balances update immediately and this cannot be undone." pending="Settling…">
                  Settle and pay out
                </SubmitButton>
              </form>
            )}

            {q.status === "open" && (
              <details>
                <summary className="small muted">Edit{bets.length === 0 ? " or delete" : ""}</summary>
                <div className="stack" style={{ marginTop: 10 }}>
                  {bets.length > 0 && <p className="small muted" style={{ margin: 0 }}>Answers can&apos;t change once people have bet.</p>}
                  <QuestionForm q={q} events={events} rounds={rounds} />
                  {bets.length === 0 && (
                    <form action={deleteQuestion}>
                      <input type="hidden" name="id" value={q.id} />
                      <SubmitButton className="danger" confirm="Delete this question?">Delete</SubmitButton>
                    </form>
                  )}
                </div>
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}

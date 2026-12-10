import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getEvents, getWallet } from "@/lib/data";
import { formatDateTime, formatShortDate } from "@/lib/format";
import { MESSAGES } from "@/lib/season";
import type { LedgerRow, Prediction, Question } from "@/lib/types";
import { BBHelp } from "@/components/BB";
import { SubmitButton } from "@/components/Buttons";
import { Countdown } from "@/components/Countdown";
import { BetForm } from "./BetForm";
import { withdrawBet } from "./actions";

export const metadata = { title: "Place your bets" };
export const dynamic = "force-dynamic";

const KIND_LABEL: Record<LedgerRow["kind"], string> = {
  start: "Starting fortune",
  prediction: "Bet settled",
  champion: "Champion bonus",
  bailout: "Emergency bailout",
  adjustment: "Control Room adjustment",
};

export default async function BetsPage() {
  const { supabase, user } = await requireUser("/bets");
  const now = Date.now();
  const [wallet, events, { data: qs }, { data: preds }, { data: ledger }] = await Promise.all([
    getWallet(supabase),
    getEvents(supabase),
    supabase.from("questions").select("*").order("locks_at").order("created_at").returns<Question[]>(),
    // RLS: my own predictions, plus everyone's once a question has locked.
    supabase.from("predictions").select("*").returns<Prediction[]>(),
    supabase.from("ledger").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(40).returns<LedgerRow[]>(),
  ]);
  const questions = qs ?? [];
  const all = preds ?? [];
  const mine = new Map(all.filter((p) => p.user_id === user.id).map((p) => [p.question_id, p]));
  const isOpen = (q: Question) => q.status === "open" && new Date(q.locks_at).getTime() > now;
  const open = questions.filter(isOpen);
  const locked = questions.filter((q) => q.status === "open" && !isOpen(q));
  const settled = questions.filter((q) => q.status !== "open").reverse();
  const eventTitle = (id: string | null) => events.find((e) => e.id === id)?.title;
  const promptById = new Map(questions.map((q) => [q.id, q.prompt]));

  const distribution = (q: Question) => {
    const ps = all.filter((p) => p.question_id === q.id);
    return (
      <div className="dist">
        {q.options.map((o, i) => {
          const n = ps.filter((p) => p.option_index === i).length;
          const pct = ps.length ? Math.round((n / ps.length) * 100) : 0;
          return (
            <div key={i} className="dist-row">
              <i style={{ width: `${pct}%` }} />
              <span>{q.correct_option === i ? "✅ " : ""}{o}</span>
              <span className="muted">{n} · {pct}%</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <main className="theme-bets stack" style={{ gap: 16 }}>
      <div className="page-head">
        <p className="kicker">The Beast Bucks Exchange</p>
        <h1>Place your bets</h1>
        <p className="lede">Pick an answer. Bet 50, 100 or 250. Right: you win your bet. Wrong: you lose it.</p>
      </div>

      <div className="market-bar">
        <div className="card stat"><div className="label">Balance</div><div className="value">{wallet.balance.toLocaleString("en-US")}</div></div>
        <div className="card stat"><div className="label">On the line</div><div className="value">{wallet.pending.toLocaleString("en-US")}</div></div>
        <div className="card stat card-gold"><div className="label">Available</div><div className="value up">{wallet.available.toLocaleString("en-US")}</div></div>
      </div>
      <div className="center small muted">All amounts in Beast Bucks <BBHelp /></div>

      <h2>Open markets</h2>
      {open.length === 0 && (
        <div className="card center muted">{MESSAGES.marketsClosed} New questions arrive each week.</div>
      )}
      {open.map((q) => {
        const cur = mine.get(q.id);
        return (
          <section key={q.id} id={`q-${q.id}`} className="card question">
            <div className="row between">
              <span className="badge good">Open{eventTitle(q.event_id) ? ` · ${eventTitle(q.event_id)}` : ""}</span>
              <span className="small muted">Closes {formatDateTime(q.locks_at)}</span>
            </div>
            <h3>{q.prompt}</h3>
            <Countdown target={q.locks_at} serverNow={now} size="sm" done="CLOSED" />
            <BetForm
              questionId={q.id}
              options={q.options}
              current={cur ? { option: cur.option_index, wager: cur.wager } : null}
              available={wallet.available + (cur?.wager ?? 0)}
            />
            {cur && (
              <form action={withdrawBet}>
                <input type="hidden" name="question_id" value={q.id} />
                <SubmitButton className="link" pending="Withdrawing…">Withdraw my bet</SubmitButton>
              </form>
            )}
          </section>
        );
      })}

      {locked.length > 0 && <h2>Awaiting results</h2>}
      {locked.map((q) => {
        const cur = mine.get(q.id);
        return (
          <section key={q.id} id={`q-${q.id}`} className="card question">
            <div className="row between">
              <span className="badge">🔒 Locked</span>
              <span className="small muted">{MESSAGES.marketsClosed}</span>
            </div>
            <h3>{q.prompt}</h3>
            <p style={{ margin: 0 }}>
              {cur ? <>You bet <strong>{cur.wager} BB</strong> on <strong>{q.options[cur.option_index]}</strong>.</> : <span className="muted">You sat this one out.</span>}
            </p>
            {distribution(q)}
          </section>
        );
      })}

      {settled.length > 0 && <h2>Results</h2>}
      {settled.map((q) => {
        const cur = mine.get(q.id);
        return (
          <section key={q.id} id={`q-${q.id}`} className="card question">
            <div className="row between">
              {q.status === "void" ? <span className="badge">Voided</span> : <span className="badge gold">Settled</span>}
              {cur?.outcome === "won" && <span className="badge good">+{cur.wager} BB</span>}
              {cur?.outcome === "lost" && <span className="badge bad">−{cur.wager} BB</span>}
            </div>
            <h3>{q.prompt}</h3>
            {q.status === "resolved" && q.correct_option !== null && (
              <p style={{ margin: 0 }}>Answer: <strong>{q.options[q.correct_option]}</strong></p>
            )}
            {cur && (
              <p className="small muted" style={{ margin: 0 }}>
                You picked {q.options[cur.option_index]}.{" "}
                {cur.outcome === "won" ? "Visionary." : cur.outcome === "lost" ? "Bold. Wrong, but bold." : "Refunded."}
              </p>
            )}
            {q.status === "resolved" && distribution(q)}
          </section>
        );
      })}

      <section className="card stack">
        <h2>Transaction history</h2>
        {(ledger ?? []).map((l) => (
          <div key={l.id} className="row between">
            <span>
              {KIND_LABEL[l.kind]}
              <span className="small muted">
                {" · "}{formatShortDate(l.created_at)}
                {l.kind === "prediction" && promptById.get(l.ref) ? ` · ${promptById.get(l.ref)}` : ""}
                {l.note ? ` · ${l.note}` : ""}
              </span>
            </span>
            <strong className={l.amount > 0 ? "up" : "down"}>{l.amount > 0 ? "+" : "−"}{Math.abs(l.amount).toLocaleString("en-US")}</strong>
          </div>
        ))}
      </section>
      <p className="center small muted"><Link href="/rules">How betting works</Link></p>
    </main>
  );
}

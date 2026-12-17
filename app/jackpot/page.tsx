import { requireUser } from "@/lib/auth";
import { getSettings, getTiers } from "@/lib/data";
import { jackpotState } from "@/lib/economy";
import { formatDateTime } from "@/lib/format";
import type { Contestant, Ticket } from "@/lib/types";
import { Confetti } from "@/components/Confetti";
import { ContestantFace, contestantLabel, isOut } from "@/components/ContestantFace";
import { Countdown } from "@/components/Countdown";
import { Picker } from "./Picker";

export const metadata = { title: "Mega Jackpot" };
export const dynamic = "force-dynamic";

const bb = (n: number) => `${n.toLocaleString("en-US")} BB`;

export default async function JackpotPage() {
  const { supabase, user } = await requireUser("/jackpot");
  const now = Date.now();
  const [tiers, settings, { data: cs }, { data: ticket }, { data: board }] = await Promise.all([
    getTiers(supabase),
    getSettings(supabase),
    supabase.from("contestants").select("*").order("number", { nullsFirst: false }).order("name").returns<Contestant[]>(),
    supabase.from("jackpot_tickets").select("*").eq("user_id", user.id).maybeSingle<Ticket>(),
    supabase.rpc("jackpot_board"),
  ]);
  const contestants = cs ?? [];
  const state = jackpotState(tiers, now);
  const mine = ticket ? contestants.find((c) => c.id === ticket.contestant_id) : null;
  const holders = (board ?? []).length;
  const won = mine?.status === "winner";
  const lost = mine && isOut(mine);
  const crowned = settings.winner_contestant_id;

  return (
    <main className="theme-champion stack" style={{ gap: 16 }}>
      <div className="page-head">
        <p className="kicker">The Mega Jackpot</p>
        <h1><span className="metal">FORTUNE FAVORS THE RECKLESS.</span></h1>
        <p className="lede">Pick the season&apos;s winner. Free to enter. The earlier you lock in, the bigger the prize.</p>
      </div>

      {ticket && mine ? (
        <section className={`ticket card ${won ? "card-gold" : ""} ${lost ? "ticket-void" : ""}`}>
          <p className="kicker" style={{ margin: 0 }}>Official Mega Jackpot ticket · {ticket.title}</p>
          <div className="ticket-body">
            <div className="contestant" style={{ maxWidth: 140 }}><ContestantFace c={mine} /></div>
            <div className="stack" style={{ gap: 4 }}>
              <strong style={{ fontSize: "1.3rem" }}>{contestantLabel(mine)}</strong>{mine.player_name && <span className="player-name">{mine.player_name}</span>}
              <span className="big-num metal">{bb(ticket.jackpot)}</span>
              <span className="small muted">Locked {formatDateTime(ticket.created_at)}</span>
              <span className={`badge ${won ? "gold" : lost ? "bad" : "good"}`}>
                {won ? "WINNER — PAID" : lost ? "Eliminated" : "Still alive"}
              </span>
            </div>
          </div>
          {won && <><p className="banner">Generational wealth acquired. It cannot be inherited, withdrawn or spent.</p><Confetti id={`jackpot-${ticket.user_id}`} /></>}
          {lost && <p className="banner bad">🕯️ Your retirement plan has officially collapsed.</p>}
          {!won && !lost && <p className="small muted" style={{ margin: 0 }}>Potential winnings: <strong>{bb(ticket.jackpot)}</strong>. One pick. One fortune. No second chances.</p>}
        </section>
      ) : state.closed || crowned ? (
        <div className="card center stack">
          <strong>🔒 Mega Jackpot entries are closed.</strong>
          <span className="muted">History remembers the bold. Nobody remembers the financially responsible.</span>
        </div>
      ) : (
        <>
          <section className="card card-gold center stack jackpot-hero">
            <p className="kicker" style={{ margin: 0 }}>Current jackpot · {state.current!.title}</p>
            <div className="jackpot-amount metal">{state.current!.amount.toLocaleString("en-US")}</div>
            <p className="small" style={{ margin: 0 }}>Beast Bucks. Cash value: $0.00.</p>
            <p className="kicker" style={{ margin: "8px 0 0" }}>
              {state.next ? `Drops to ${bb(state.next.amount)} in` : "Entries close in"}
            </p>
            <Countdown target={state.current!.closes_at} serverNow={now} size="md" done="DROPPING…" />
            <p className="small muted" style={{ margin: 0 }}>{formatDateTime(state.current!.closes_at)}</p>
            {state.missOut > 0 && (
              <p className="banner bad" style={{ margin: 0 }}>Your indecision could cost you {bb(state.missOut)}.</p>
            )}
          </section>
          <p className="center muted small" style={{ margin: 0 }}>
            While you sit here contemplating your options, generational wealth is slipping through your fingers.
          </p>
          {contestants.filter((c) => !isOut(c)).length === 0 ? (
            <div className="card coming-soon stack">
              <span className="big-emoji" aria-hidden="true">🕵️</span>
              <h2>The contestants are being processed</h2>
              <p className="muted" style={{ margin: 0 }}>Check back soon. The jackpot clock is still ticking.</p>
            </div>
          ) : (
            <Picker contestants={contestants.filter((c) => !isOut(c))} jackpot={state.current!.amount} title={state.current!.title} />
          )}
        </>
      )}

      <section className="card stack">
        <h2>The jackpot schedule</h2>
        <p className="small muted" style={{ margin: 0 }}>
          The prize drops when each new episode is officially released, whether or not we&apos;ve watched it. Multiple winners each get their full amount.
        </p>
        <div className="tiers">
          {tiers.map((t) => {
            const closed = new Date(t.closes_at).getTime() <= now;
            const current = state.current?.tier === t.tier;
            return (
              <div key={t.tier} className={`tier ${closed ? "closed" : ""} ${current ? "current" : ""}`}>
                <span className="tier-amt">{t.amount.toLocaleString("en-US")}</span>
                <span><strong>{t.title}</strong><br /><span className="small muted">{closed ? "Closed" : `Until ${formatDateTime(t.closes_at)}`}</span></span>
              </div>
            );
          })}
        </div>
        <p className="small muted" style={{ margin: 0 }}>{holders} ticket{holders === 1 ? "" : "s"} locked so far. Picks stay secret until entries close.</p>
      </section>
    </main>
  );
}

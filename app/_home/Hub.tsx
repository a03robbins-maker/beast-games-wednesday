import Link from "next/link";
import { CountUp } from "@/components/CountUp";
import { Avatar } from "@/components/Avatar";
import { BB } from "@/components/BB";
import { Confetti } from "@/components/Confetti";
import { Countdown } from "@/components/Countdown";
import { Ticker } from "@/components/Ticker";
import type { Profile } from "@/lib/economy";
import { formatLongDate, formatShortDate, formatTime } from "@/lib/format";
import { MESSAGES, ordinal } from "@/lib/season";
import type { Activity, Wallet, WatchEvent } from "@/lib/types";

const ICON: Record<string, string> = {
  bailout: "🏦", ticket: "🎟️", collapse: "🕯️", upgrade: "📈", downgrade: "📉", transfer: "💸", jackpot: "💰", attendance: "🍿", snacks: "🥨", twist: "😱", fraud: "🚨",
};

export function Hub({
  name, avatarUrl, wallet, me, players, next, ticker, round, jackpot, notices, activity, headline, seasonOver, now, holiday,
}: {
  name: string;
  avatarUrl: string | null;
  wallet: Wallet;
  me: Profile | undefined;
  players: number;
  next: WatchEvent | null;
  ticker: string[];
  round: { name: string; accepting: boolean; closes_at: string | null; opens_at: string | null; bets: number } | null;
  jackpot: { open: number | null; closes_at: string | null };
  notices: { tone: "gold" | "bad" | ""; text: string }[];
  holiday?: { label: string; back_at: string } | null;
  activity: Activity[];
  headline: { id: string; text: string } | null;
  seasonOver: boolean;
  now: number;
}) {
  const ticket = me?.ticket;
  return (
    <>
      <Ticker items={ticker} />
      <main className="stack" style={{ gap: 18 }}>
        <section className="hub-hero">
          <div className="welcome">
            <Link href="/account" aria-label="Your profile"><Avatar name={name} url={avatarUrl} size={64} /></Link>
            <div>
              <p className="kicker" style={{ margin: 0 }}>Welcome back to the arena</p>
              <h1>{name}</h1>
            </div>
          </div>

          {me?.crown && (
            <>
              <div className="banner">👑 {MESSAGES.firstPlace} You are in first place.</div>
              <Confetti id={`lead-${me.balance}`} />
            </>
          )}
          {holiday && (
            <div className="holiday card card-gold center stack">
              <strong className="holiday-title">{holiday.label}</strong>
              <span className="small muted">No bets, no bailouts this week. The markets reopen before the next watch night.</span>
              <Countdown target={holiday.back_at} serverNow={now} size="sm" done="WE'RE BACK" />
            </div>
          )}
          {notices.map((n, i) => <div key={i} className={`notice ${n.tone}`}>{n.text}</div>)}

          <div className="stat-row">
            <div className="card card-gold stat">
              <div className="label">Your fortune</div>
              <div className="value metal"><CountUp value={wallet.balance} storeKey={`balance-${me?.id ?? "me"}`} /></div>
              <div className="small muted"><BB amount={wallet.available} /> available</div>
            </div>
            <Link href={`/leaderboard#p-${me?.id ?? ""}`} className="card stat" style={{ color: "inherit" }}>
              <div className="label">Rank · BeastCredit</div>
              <div className="value">{me ? ordinal(me.rank) : "—"} <span className={`rating r-${me?.rating.code ?? "A"}`}>{me?.rating.code ?? "A"}</span></div>
              <div className="small muted">of {players} · {me?.rating.title ?? "Financially Stable"}</div>
            </Link>
          </div>
        </section>

        {round?.accepting && round.closes_at && (
          // While betting is open, the round is the main thing to do: keep it near the top.
          <Link href="/bets" className={`card stack center round-cta ${round.bets < 3 ? "card-gold" : ""}`} style={{ color: "inherit" }}>
            <p className="kicker" style={{ margin: 0 }}>{round.name}: betting closes in</p>
            <Countdown target={round.closes_at} serverNow={now} size="sm" done="CLOSED" />
            <span className="small muted">
              {round.bets === 0 ? "You haven't placed a survival bet yet." : `${round.bets} of 3 survival bets placed.`}
            </span>
            <span className="cta-line">{round.bets < 3 ? "Place your bets" : "Review your bets"} →</span>
          </Link>
        )}

        {headline && (
          <Link href={`/journal/${headline.id}`} className="card stack" style={{ color: "inherit", gap: 4 }}>
            <span className="kicker" style={{ margin: 0 }}>📰 Beast Street Journal</span>
            <strong style={{ fontSize: "1.15rem" }}>{headline.text}</strong>
          </Link>
        )}

        {next && (
          <Link href={`/events/${next.id}`} className="card stack center" style={{ color: "inherit" }}>
            <p className="kicker" style={{ margin: 0 }}>Next: {next.title}</p>
            <Countdown target={next.starts_at} serverNow={now} size="md" done="HAPPENING NOW" />
            <span className="muted small">{formatLongDate(next.starts_at)} · {formatTime(next.starts_at)}{next.location ? ` · ${next.location}` : ""}</span>
          </Link>
        )}

        <nav className="nav-cards" aria-label="Game">
          <Link href="/jackpot" className="nav-card nc-champion">
            <span className="nc-icon" aria-hidden="true">💰</span>
            <span className="nc-title">Mega Jackpot</span>
            <span className="nc-sub">
              {ticket ? `Your ticket: ${ticket.jackpot.toLocaleString("en-US")} BB${ticket.status === "eliminated" ? " (collapsed)" : ""}`
                : jackpot.open ? `${jackpot.open.toLocaleString("en-US")} BB — act now` : "Entries closed"}
            </span>
          </Link>
          <Link href="/bets" className="nav-card nc-bets">
            <span className="nc-icon" aria-hidden="true">💸</span>
            <span className="nc-title">Place your bets</span>
            <span className="nc-sub">
              {!round ? "Markets closed" : round.accepting ? `Open · ${round.bets}/3 survival bets placed` : "Awaiting results"}
            </span>
          </Link>
          <Link href="/leaderboard" className="nav-card nc-ranks">
            <span className="nc-icon" aria-hidden="true">🏆</span>
            <span className="nc-title">Leaderboard</span>
            <span className="nc-sub">{seasonOver ? "Final standings & awards" : me ? `You're ${ordinal(me.rank)}` : "See the standings"}</span>
          </Link>
          <Link href="/event" className="nav-card nc-event">
            <span className="nc-icon" aria-hidden="true">🍿</span>
            <span className="nc-title">Next event</span>
            <span className="nc-sub">RSVP and snacks</span>
          </Link>
        </nav>

        {activity.length > 0 && (
          <section className="card stack">
            <h2 style={{ margin: 0 }}>Market activity</h2>
            <ul className="feed">
              {activity.map((a) => (
                <li key={a.id}>
                  <span aria-hidden="true">{/^\p{Extended_Pictographic}/u.test(a.body) ? "" : ICON[a.kind] ?? "📣"}</span>
                  <span style={{ whiteSpace: "pre-line" }}>{a.body} <span className="when">· {formatShortDate(a.created_at)}</span></span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="center small muted">The world&apos;s least consequential financial market. · <Link href="/rules">How it works</Link></p>
      </main>
    </>
  );
}

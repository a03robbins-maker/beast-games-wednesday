import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { BB } from "@/components/BB";
import { Confetti } from "@/components/Confetti";
import { Countdown } from "@/components/Countdown";
import { Ticker } from "@/components/Ticker";
import { formatLongDate, formatTime } from "@/lib/format";
import { MESSAGES, ordinal, type Ranked } from "@/lib/season";
import type { Wallet, WatchEvent } from "@/lib/types";

export function Hub({
  name,
  avatarUrl,
  wallet,
  me,
  players,
  next,
  ticker,
  openBets,
  championName,
  championOut,
  bailedOut,
  now,
}: {
  name: string;
  avatarUrl: string | null;
  wallet: Wallet;
  me: Ranked | undefined;
  players: number;
  next: WatchEvent | null;
  ticker: string[];
  openBets: number;
  championName: string | null;
  championOut: boolean;
  bailedOut: boolean;
  now: number;
}) {
  const leading = me?.crown;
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

          {leading && (
            <>
              <div className="banner">👑 {MESSAGES.firstPlace} You are in first place.</div>
              <Confetti id={`lead-${me?.balance}`} />
            </>
          )}
          {bailedOut && <div className="banner">🏦 {MESSAGES.bailout} +100 BB.</div>}
          {championOut && <div className="banner bad">🕯️ {championName} was eliminated. {MESSAGES.championEliminated}</div>}

          <div className="stat-row">
            <div className="card card-gold stat">
              <div className="label">Your fortune</div>
              <div className="value metal">{wallet.balance.toLocaleString("en-US")}</div>
              <div className="small muted">
                <BB amount={wallet.available} /> available
              </div>
            </div>
            <Link href="/leaderboard" className="card stat" style={{ color: "inherit" }}>
              <div className="label">Your rank</div>
              <div className="value">{me ? ordinal(me.rank) : "—"}</div>
              <div className="small muted">
                of {players} · {me?.title ?? "Professional Guesser"}
              </div>
            </Link>
          </div>
        </section>

        {next && (
          <Link href={`/events/${next.id}`} className="card stack center" style={{ color: "inherit" }}>
            <p className="kicker" style={{ margin: 0 }}>Next: {next.title}</p>
            <Countdown target={next.starts_at} serverNow={now} size="md" done="HAPPENING NOW" />
            <span className="muted small">{formatLongDate(next.starts_at)} · {formatTime(next.starts_at)}</span>
          </Link>
        )}

        <nav className="nav-cards" aria-label="Game">
          <Link href="/champion" className="nav-card nc-champion">
            <span className="nc-icon" aria-hidden="true">👑</span>
            <span className="nc-title">Who wins it all?</span>
            <span className="nc-sub">{championName ? `Your pick: ${championName}` : "Pick your champion"}</span>
          </Link>
          <Link href="/bets" className="nav-card nc-bets">
            <span className="nc-icon" aria-hidden="true">💸</span>
            <span className="nc-title">Place your bets</span>
            <span className="nc-sub">{openBets ? `${openBets} open market${openBets === 1 ? "" : "s"}` : "Markets closed"}</span>
          </Link>
          <Link href="/leaderboard" className="nav-card nc-ranks">
            <span className="nc-icon" aria-hidden="true">🏆</span>
            <span className="nc-title">Leaderboard</span>
            <span className="nc-sub">{me ? `You're ${ordinal(me.rank)}` : "See the standings"}</span>
          </Link>
          <Link href="/event" className="nav-card nc-event">
            <span className="nc-icon" aria-hidden="true">🍿</span>
            <span className="nc-title">Next event</span>
            <span className="nc-sub">RSVP and snacks</span>
          </Link>
        </nav>

        <p className="center">
          <Link href="/rules" className="btn secondary">📜 How it works</Link>
        </p>
      </main>
    </>
  );
}

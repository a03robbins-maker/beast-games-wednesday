import Link from "next/link";
import { Countdown } from "@/components/Countdown";
import { FloatingFaces } from "@/components/FloatingFaces";
import { Trailer } from "@/components/Trailer";
import { formatLongDate, formatTime } from "@/lib/format";
import type { WatchEvent } from "@/lib/types";

const FEATURES = [
  { icon: "💰", title: "Win the Mega Jackpot", body: "Pick the season winner early. Up to 100,000 Beast Bucks. One pick, no take-backs." },
  { icon: "💸", title: "Bet on survival", body: "Back three contestants a round. Survive: double. Eliminated: gone." },
  { icon: "🍿", title: "Show up", body: "Watch parties, snacks, screaming at the television. Attendance is noted." },
  { icon: "🏆", title: "Dominate", body: "Richest player wins eternal glory and absolutely nothing else." },
];

export function Arena({
  next,
  faces,
  trailerId,
  now,
}: {
  next: WatchEvent | null;
  faces: string[];
  trailerId: string | null;
  now: number;
}) {
  return (
    <>
      <section className="arena">
        <FloatingFaces photos={faces} />
        <div className="arena-inner">
          <p className="kicker">Season 3 · Watch parties · Every Wednesday</p>
          <h1 className="arena-title">
            <span className="metal">Beast Games</span>
            <span className="sub">Wednesday</span>
          </h1>
          <p className="tagline">Five Wednesdays. One champion. Zero financial consequences.</p>
          {next ? (
            <>
              <p className="kicker" style={{ marginTop: 8 }}>
                {next.title} · {formatLongDate(next.starts_at)} · {formatTime(next.starts_at)}
              </p>
              <Countdown target={next.starts_at} serverNow={now} done="THE GAMES HAVE BEGUN" />
            </>
          ) : (
            <p className="big-num metal">SEASON COMPLETE</p>
          )}
          <Link href="/login" className="btn btn-gold btn-huge">Enter the Arena</Link>
          <p className="tagline-2">Millions in imaginary winnings. Absolutely nothing at stake.</p>
          <span className="scroll-hint" aria-hidden="true">▼ Scroll ▼</span>
        </div>
      </section>

      <section className="section stack" style={{ gap: 18 }}>
        <div className="center">
          <p className="kicker">How it works</p>
          <h2>Four steps to financial ruin</h2>
        </div>
        <div className="feature-grid">
          {FEATURES.map((f) => (
            <div key={f.title} className="card feature">
              <div className="icon" aria-hidden="true">{f.icon}</div>
              <h3>{f.title}</h3>
              <p className="muted" style={{ margin: 0 }}>{f.body}</p>
            </div>
          ))}
        </div>
        <p className="center muted small">
          Official Beast Bucks cash value: $0.00. <Link href="/rules">Read the rulebook</Link>
        </p>
      </section>

      <section className="section stack" style={{ gap: 18 }}>
        <div className="center">
          <p className="kicker">Exhibit A</p>
          <h2>The official trailer</h2>
        </div>
        <Trailer videoId={trailerId} />
        <div className="center" style={{ marginTop: 10 }}>
          <Link href="/login" className="btn btn-gold btn-huge">Enter the Arena</Link>
        </div>
      </section>
    </>
  );
}

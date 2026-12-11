"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const KEY = "bgw-welcome-v1";

const SLIDES = [
  {
    icon: "💰",
    title: "Lock in your Mega Jackpot pick",
    body: "One free pick for the whole season: who wins Beast Games? Pick early: it's worth 100,000 BB now and drops after every episode. Once locked, it never changes.",
    link: { href: "/jackpot", label: "Make my pick" },
  },
  {
    icon: "💸",
    title: "Bet on who survives",
    body: "Each watch night opens a betting round. Pick up to 3 contestants to survive the episodes, 50–500 BB each. Right doubles your stake, wrong loses it. There are fun prop bets too.",
    link: { href: "/bets", label: "See this week's bets" },
  },
  {
    icon: "🍿",
    title: "Show up, bring snacks, get paid",
    body: "Coming to a watch night pays +100 BB, bringing snacks +50 BB. Missed the party? The spoiler shield hides results until you've watched. Highest balance at the finale wins.",
    tip: "Tip: add this site to your home screen (Share → Add to Home Screen) so it opens like an app.",
  },
] as const;

/** Three-screen "how to play", shown once on each device. */
export function Welcome({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    try { if (!localStorage.getItem(KEY)) setOpen(true); } catch { /* private mode: skip */ }
  }, []);
  if (!open) return null;
  const close = () => { try { localStorage.setItem(KEY, "1"); } catch {} setOpen(false); };
  const s = SLIDES[i];
  const last = i === SLIDES.length - 1;

  return (
    <div className="tour-backdrop" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="tour card card-gold stack center">
        <button type="button" className="tour-skip link" onClick={close}>Skip</button>
        {i === 0 && <p className="kicker" style={{ margin: 0 }}>Welcome{name ? `, ${name}` : ""}</p>}
        <div className="tour-icon" aria-hidden="true">{s.icon}</div>
        <h2 id="welcome-title" style={{ margin: 0 }}>{s.title}</h2>
        <p className="muted" style={{ margin: 0 }}>{s.body}</p>
        {"tip" in s && <p className="small" style={{ margin: 0 }}>{s.tip}</p>}
        <div className="tour-dots" aria-hidden="true">
          {SLIDES.map((_, j) => <span key={j} className={j === i ? "on" : ""} />)}
        </div>
        <div className="row" style={{ gap: 10, justifyContent: "center" }}>
          {i > 0 && <button type="button" className="secondary" onClick={() => setI(i - 1)}>Back</button>}
          {last
            ? <button type="button" className="btn-gold" onClick={close}>Let&apos;s go</button>
            : <button type="button" className="btn-gold" onClick={() => setI(i + 1)}>Next</button>}
        </div>
        {"link" in s && <Link href={s.link.href} className="small" onClick={close}>{s.link.label} →</Link>}
      </div>
    </div>
  );
}

/** For the rules page: show the walkthrough again. */
export function ReplayWelcome() {
  return (
    <button type="button" className="secondary" onClick={() => { try { localStorage.removeItem(KEY); } catch {} location.href = "/"; }}>
      Replay the welcome tour
    </button>
  );
}

"use client";

import { useEffect, useState } from "react";
import { fireConfetti, playCue, reducedMotion } from "@/lib/fx";

export type RevealCard = { label: string; detail: string; amount: number; outcome: "won" | "lost" | "void" };

const STEP = 420; // ms between cards

/** Once per round per device: your bets from the round that just settled flip
 *  over one at a time, then the round's total counts up. Tap anywhere to skip. */
export function ResultsReveal({ roundId, roundName, cards }: { roundId: string; roundName: string; cards: RevealCard[] }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(0);
  const [net, setNet] = useState(0);
  const total = cards.reduce((n, c) => n + c.amount, 0);
  const done = shown >= cards.length;

  useEffect(() => {
    const key = `bgw-reveal-${roundId}`;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, "1"); } catch { return; }
    setOpen(true);
    if (reducedMotion()) { setShown(cards.length); setNet(total); }
  }, [roundId, cards.length, total]);

  // Flip the next card.
  useEffect(() => {
    if (!open || done) return;
    const t = setTimeout(() => {
      const c = cards[shown];
      playCue(c.outcome === "won" ? "win" : c.outcome === "lost" ? "lose" : "tap");
      if (c.outcome === "won" && "vibrate" in navigator) navigator.vibrate?.(12);
      setShown((n) => n + 1);
    }, shown === 0 ? 500 : STEP);
    return () => clearTimeout(t);
  }, [open, shown, done, cards]);

  // Then count the total.
  useEffect(() => {
    if (!open || !done || net === total) return;
    const start = performance.now(); let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 700);
      setNet(Math.round(total * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
      else if (total > 0) fireConfetti();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, done, total]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [open]);

  if (!open) return null;
  const skip = () => { if (!done) { setShown(cards.length); setNet(total); } else setOpen(false); };
  const sign = (n: number) => (n > 0 ? `+${n.toLocaleString("en-US")}` : n < 0 ? `−${Math.abs(n).toLocaleString("en-US")}` : "±0");

  return (
    <div className="reveal" role="dialog" aria-modal="true" aria-label={`${roundName} results`} onClick={skip}>
      <div className="reveal-panel" onClick={(e) => e.stopPropagation()}>
        <p className="kicker">Results are in</p>
        <h2 className="reveal-title">{roundName}</h2>
        <div className="reveal-cards">
          {cards.map((c, i) => (
            <div key={i} className={`reveal-card ${i < shown ? `flipped ${c.outcome}` : ""}`}>
              <div className="reveal-inner">
                <div className="reveal-face reveal-back" aria-hidden={i < shown}>?</div>
                <div className="reveal-face reveal-front" aria-hidden={i >= shown}>
                  <span className="reveal-label">{c.label}</span>
                  <span className="small muted">{c.detail}</span>
                  <strong className="reveal-amt">{c.outcome === "void" ? "Refunded" : sign(c.amount)}</strong>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className={`reveal-net ${done ? "in" : ""} ${total > 0 ? "up" : total < 0 ? "down" : ""}`}>
          <span className="small muted">This round</span>
          <strong>{sign(net)} BB</strong>
        </div>
        <button type="button" className={done ? "" : "secondary"} onClick={skip}>
          {done ? (total > 0 ? "Cash it 💰" : total < 0 ? "Pain. Close" : "Close") : "Skip"}
        </button>
      </div>
    </div>
  );
}

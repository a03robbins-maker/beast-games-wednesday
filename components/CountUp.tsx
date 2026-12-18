"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { reducedMotion } from "@/lib/fx";

/** A number that ticks from the last value this device saw to the new one.
 *  First visit (nothing stored) starts from `startFrom`, or shows the number straight away. */
export function CountUp({ value, storeKey, className, startFrom, signed = false }:
  { value: number; storeKey: string; className?: string; startFrom?: number; signed?: boolean }) {
  const [shown, setShown] = useState(value);
  const [moving, setMoving] = useState<"up" | "down" | null>(null);
  const raf = useRef(0);
  const el = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const key = `bgw-count-${storeKey}`;
    let from: number | null = startFrom ?? null;
    try { const s = localStorage.getItem(key); if (s !== null && s !== "") from = Number(s); localStorage.setItem(key, String(value)); } catch {}
    if (from === null || !Number.isFinite(from) || from === value || reducedMotion()) { setShown(value); return; }
    let startAt = performance.now();
    const dur = Math.min(1400, 500 + Math.abs(value - from) / 4);
    setShown(from);
    const tick = (t: number) => {
      const p = Math.min(1, (t - startAt) / dur);
      const e = 1 - Math.pow(1 - p, 4);            // ease-out
      setShown(Math.round(from! + (value - from!) * e));
      if (p < 1) raf.current = requestAnimationFrame(tick);
      else setMoving(null);
    };
    // Start once the number is on screen (it may be further down the page).
    let delay: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const begin = performance.now() + 250;
      delay = setTimeout(() => { setMoving(value > from! ? "up" : "down"); raf.current = requestAnimationFrame((t) => { startAt = t; tick(t); }); }, Math.max(0, begin - performance.now()));
    });
    if (el.current) io.observe(el.current);
    return () => { io.disconnect(); clearTimeout(delay); cancelAnimationFrame(raf.current); };
  }, [value, storeKey, startFrom]);

  const fmt = (n: number) => (signed ? (n > 0 ? "+" : n < 0 ? "−" : "±") : n < 0 ? "−" : "") + Math.abs(n).toLocaleString("en-US");
  return (
    <span ref={el} className={`countup ${moving ? `counting ${moving}` : ""} ${className ?? ""}`} aria-label={fmt(value)}>
      <span aria-hidden="true">{fmt(shown)}</span>
    </span>
  );
}

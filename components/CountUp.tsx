"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { reducedMotion } from "@/lib/fx";

/** A number that ticks from the last value this device saw to the new one.
 *  First visit (nothing stored) shows the number straight away. */
export function CountUp({ value, storeKey, className }: { value: number; storeKey: string; className?: string }) {
  const [shown, setShown] = useState(value);
  const [moving, setMoving] = useState<"up" | "down" | null>(null);
  const raf = useRef(0);

  useLayoutEffect(() => {
    const key = `bgw-count-${storeKey}`;
    let from: number | null = null;
    try { const s = localStorage.getItem(key); if (s !== null && s !== "") from = Number(s); localStorage.setItem(key, String(value)); } catch {}
    if (from === null || !Number.isFinite(from) || from === value || reducedMotion()) { setShown(value); return; }
    const start = performance.now();
    const dur = Math.min(1400, 500 + Math.abs(value - from) / 4);
    setShown(from);
    setMoving(value > from ? "up" : "down");
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      const e = 1 - Math.pow(1 - p, 4);            // ease-out
      setShown(Math.round(from! + (value - from!) * e));
      if (p < 1) raf.current = requestAnimationFrame(tick);
      else setMoving(null);
    };
    const delay = setTimeout(() => { raf.current = requestAnimationFrame(tick); }, 250);
    return () => { clearTimeout(delay); cancelAnimationFrame(raf.current); };
  }, [value, storeKey]);

  return (
    <span className={`countup ${moving ? `counting ${moving}` : ""} ${className ?? ""}`} aria-label={value.toLocaleString("en-US")}>
      <span aria-hidden="true">{shown.toLocaleString("en-US")}</span>
    </span>
  );
}

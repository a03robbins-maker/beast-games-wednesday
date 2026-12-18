"use client";

import { useLayoutEffect, useRef, useState } from "react";

/** Your place on the board. If it changed since your last visit (remembered
 *  on this device), the row glows and the number nudges in from where it was. */
export function RankMove({ rank, crown, userId }: { rank: number; crown: boolean; userId: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [moved, setMoved] = useState(0);

  useLayoutEffect(() => {
    const key = `bgw-rank-${userId}`;
    let prev: number | null = null;
    try {
      const v = Number(localStorage.getItem(key));
      prev = v > 0 ? v : null;
      localStorage.setItem(key, String(rank));
    } catch { /* private mode: no memory, no nudge */ }
    if (prev === null || prev === rank) return;
    setMoved(prev - rank);
    ref.current?.closest("details")?.classList.add(prev > rank ? "moved-up" : "moved-down");
  }, [rank, userId]);

  const dir = moved > 0 ? "up" : "down";
  const places = Math.abs(moved);
  return (
    <span ref={ref} className={moved ? `rk-moved${moved < 0 ? " is-down" : ""}` : undefined}>
      {crown ? "👑" : rank}
      {moved !== 0 && (
        <span className={`rk-tag ${dir}`} title={`${moved > 0 ? "Up" : "Down"} ${places} place${places === 1 ? "" : "s"} since your last visit`}>
          {moved > 0 ? "▲" : "▼"}{places}
        </span>
      )}
    </span>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [
    ["days", Math.floor(s / 86400)],
    ["hrs", Math.floor((s % 86400) / 3600)],
    ["min", Math.floor((s % 3600) / 60)],
    ["sec", s % 60],
  ] as const;
}

/** Big ticking countdown. `serverNow` keeps the first render stable. */
export function Countdown({
  target,
  serverNow,
  done = "IT'S HAPPENING",
  size = "lg",
}: {
  target: string;
  serverNow: number;
  done?: string;
  size?: "lg" | "md" | "sm";
}) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // What each cell showed last time, so only digits that changed roll in.
  const shown = useRef<Record<string, string> | null>(null);
  const left = new Date(target).getTime() - now;
  const cells = parts(left).map(([label, v]) => [label, String(v).padStart(2, "0")] as const);
  const before = shown.current;
  useEffect(() => { shown.current = Object.fromEntries(cells); });

  if (left <= 0) return <div className={`countdown countdown-${size} countdown-done`}>{done}</div>;

  return (
    <div className={`countdown countdown-${size}`} role="timer" aria-live="off">
      {cells.map(([label, text]) => (
        <div key={label} className="cd-cell">
          <span className="cd-num" suppressHydrationWarning>
            {text.split("").map((d, i) => {
              const prev = before?.[label];
              const roll = !!prev && prev.length === text.length && prev[i] !== d;
              return <span key={`${i}-${d}`} className={roll ? "cd-d roll" : "cd-d"}>{d}</span>;
            })}
          </span>
          <span className="cd-label">{label}</span>
        </div>
      ))}
    </div>
  );
}

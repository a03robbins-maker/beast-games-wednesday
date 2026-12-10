"use client";

import { useEffect, useState } from "react";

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

  const left = new Date(target).getTime() - now;
  if (left <= 0) return <div className={`countdown countdown-${size} countdown-done`}>{done}</div>;

  return (
    <div className={`countdown countdown-${size}`} role="timer" aria-live="off">
      {parts(left).map(([label, v]) => (
        <div key={label} className="cd-cell">
          <span className="cd-num" suppressHydrationWarning>{String(v).padStart(2, "0")}</span>
          <span className="cd-label">{label}</span>
        </div>
      ))}
    </div>
  );
}

// Pure game logic: no database, no React. Unit-tested in season.test.ts.

// ── Standings ──────────────────────────────────────────────
export type Standing = {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  joined_at: string;
  balance: number;
  balance_week_ago: number;
  settled: number;
  correct: number;
  bailouts: number;
  champion_id: string | null;
};

export type Ranked = Standing & {
  rank: number;
  /** Rank 7 days ago, or null if they weren't playing yet. */
  prevRank: number | null;
  /** Places gained this week (negative = dropped). */
  change: number | null;
  accuracy: number | null;
  title: string;
  crown: boolean;
  clown: boolean;
};

const WEEK = 7 * 24 * 3600 * 1000;

/** Competition ranking: equal balances share a rank (1, 2, 2, 4). */
function ranksBy<T>(rows: T[], score: (r: T) => number) {
  return rows.map((r) => 1 + rows.filter((o) => score(o) > score(r)).length);
}

export function titleFor(r: { rank: number; accuracy: number | null; settled: number; bailouts: number }, players: number, lastRank: number) {
  if (players > 1 && r.rank === 1 && lastRank > 1) return "The People's Champion";
  if (players >= 3 && r.rank === lastRank && lastRank > 1) return "Generational Fumbler";
  if (r.bailouts > 0) return "Financially Devastated";
  if (r.settled >= 3 && r.accuracy !== null && r.accuracy >= 0.7) return "The Oracle";
  if (r.settled >= 3 && r.accuracy !== null && r.accuracy < 0.4) return "Financial Menace";
  return "Professional Guesser";
}

export function rankStandings(rows: Standing[], now = Date.now()): Ranked[] {
  const sorted = [...rows].sort(
    (a, b) => b.balance - a.balance || a.display_name.localeCompare(b.display_name),
  );
  const ranks = ranksBy(sorted, (r) => r.balance);
  const veterans = sorted.filter((r) => new Date(r.joined_at).getTime() <= now - WEEK);
  const vRanks = ranksBy(veterans, (r) => r.balance_week_ago);
  const prev = new Map(veterans.map((r, i) => [r.user_id, vRanks[i]]));
  const lastRank = Math.max(...ranks, 1);

  return sorted.map((r, i) => {
    const rank = ranks[i];
    const prevRank = prev.get(r.user_id) ?? null;
    const accuracy = r.settled > 0 ? r.correct / r.settled : null;
    return {
      ...r,
      rank,
      prevRank,
      change: prevRank === null ? null : prevRank - rank,
      accuracy,
      title: titleFor({ rank, accuracy, settled: r.settled, bailouts: r.bailouts }, sorted.length, lastRank),
      crown: sorted.length > 1 && rank === 1 && lastRank > 1,
      clown: sorted.length >= 3 && rank === lastRank && lastRank > 1,
    };
  });
}

export function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// ── Watch parties ──────────────────────────────────────────
/** A watch party counts as "next" until 5 hours after it starts. */
export const PARTY_LENGTH_MS = 5 * 3600 * 1000;

export function pickNextEvent<T extends { starts_at: string; cancelled?: boolean }>(events: T[], now = Date.now()): T | null {
  return (
    [...events]
      .filter((e) => !e.cancelled)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .find((e) => new Date(e.starts_at).getTime() + PARTY_LENGTH_MS > now) ?? null
  );
}

export const RSVP_LABELS = {
  going: "Absolutely",
  maybe: "Maybe",
  not_going: "Can't make it",
} as const;
export type RsvpChoice = keyof typeof RSVP_LABELS;

// ── Messages ───────────────────────────────────────────────
export const MESSAGES = {
  joined: "A new financial powerhouse has entered the arena.",
  prediction: "Your questionable financial decision has been recorded.",
  withdrawn: "Prediction withdrawn. The markets pretend this never happened.",
  bailout: "The Federal Reserve of Wednesday has authorized an emergency bailout.",
  firstPlace: "A new regime has begun.",
  championEliminated: "Our thoughts are with you during this difficult time.",
  going: "Your presence has been deemed essential.",
  maybe: "Your indecision has been noted by the committee.",
  not_going: "Your absence will be documented in the history books.",
  snacks: "Official sponsor of Beast Games Wednesday.",
  marketsClosed: "The markets are officially closed.",
  champion: "Your champion has been registered with the authorities.",
  volunteered: "Your generous offer has been forwarded to the Control Room.",
  unvolunteered: "Hosting offer withdrawn. No one will ever know.",
  saved: "Saved. The paperwork is in order.",
  ticket: "One pick. One fortune. No second chances. Your ticket is locked.",
  survival: "Your survival bet has been filed with the Beast Bucks Exchange.",
  goingHome: "💀 Going Home bet filed. May the odds be ever in your disfavor (theirs).",
  cancelled: "Bet cancelled. The markets pretend this never happened.",
  sent: "Transfer successful. Your generosity will undoubtedly transform their financial future.",
  watchedThrough: "Got it. Everything is now based on the episodes you've watched.",
  trackerStaged: "Staged from the tracker as drafts. Check them against what you saw before approving.",
  namesImported: "Player names filled in from the tracker (marked unverified).",
  notesSaved: "Notes filed with the newsroom. Regenerate the edition to use them.",
  creditDrop: "📉 Transfer sent, and your BeastCredit rating just dropped. Generosity is not a financial strategy.",
  published: "Results published. Fortunes have changed hands.",
  fraud: "Investigation opened. The feed has been notified.",
  round: "Round saved. The markets await.",
  practice: "Practice round finished. No real Beast Bucks were harmed.",
  removed: "Member removed. Security has escorted them from the building.",
  restored: "Member restored. All is forgiven, financially speaking.",
  deleted: "Account deleted forever. The records have been shredded.",
  watched: "Spoiler shield lowered. Brace yourself.",
  reminded: "Reminders sent. Procrastinators have been notified.",
  journal: "The Beast Street Journal has gone to print.",
  imported: "Imported. The contestants have been processed.",
  voided: "Voided. Every stake has been refunded.",
} as const;
export type MessageKey = keyof typeof MESSAGES;

export function isMessageKey(k: unknown): k is MessageKey {
  return typeof k === "string" && Object.prototype.hasOwnProperty.call(MESSAGES, k);
}

// ── Breaking-news ticker ───────────────────────────────────
export type TickerInput = {
  leaderName?: string | null;
  eliminated?: { number: number | null; name: string }[];
  headline?: string | null;
  resolved?: { prompt: string; answer: string; winners: number; losers: number }[];
  announcements?: string[];
  nextEvent?: { title: string; when: string; going: number } | null;
  bailouts?: number;
};

export function buildTicker(i: TickerInput): string[] {
  const items: string[] = [];
  if (i.headline) items.push(`BEAST STREET JOURNAL: ${i.headline}`);
  for (const a of i.announcements ?? []) items.push(`OFFICIAL: ${a}`);
  if (i.leaderName) items.push(`${i.leaderName.toUpperCase()} LEADS THE STANDINGS. Analysts "deeply concerned."`);
  for (const r of (i.resolved ?? []).slice(0, 3)) {
    items.push(
      `MARKETS SETTLE: "${r.prompt}" — answer: ${r.answer}. ${r.winners} profited, ${r.losers} devastated.`,
    );
  }
  for (const e of (i.eliminated ?? []).slice(0, 3)) {
    items.push(`CONTESTANT ${e.number ? `#${e.number} ` : ""}${e.name.toUpperCase()} ELIMINATED. Several portfolios in shambles.`);
  }
  if (i.bailouts) items.push(`FEDERAL RESERVE OF WEDNESDAY issues ${i.bailouts} emergency bailout${i.bailouts === 1 ? "" : "s"}.`);
  if (i.nextEvent) {
    items.push(
      `${i.nextEvent.title.toUpperCase()}: ${i.nextEvent.when}. ${i.nextEvent.going} confirmed. Snack futures surging.`,
    );
  }
  items.push("BEAST BUCKS HOLD STEADY AT $0.00. Economists baffled.");
  items.push("The world's least consequential financial market.");
  items.push("REMINDER: Not FDIC insured. Not recognized by any legitimate financial institution.");
  return items;
}

// ── Calendar ───────────────────────────────────────────────
function icsDate(d: Date) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
function icsText(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

export type CalendarEvent = {
  id: string;
  title: string;
  startsAt: string;
  location?: string | null;
  description?: string | null;
  url: string;
};

export function buildIcs(e: CalendarEvent, now = new Date()) {
  const start = new Date(e.startsAt);
  const end = new Date(start.getTime() + 3 * 3600 * 1000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Beast Games Wednesday//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.id}@beastgames-wednesday`,
    `DTSTAMP:${icsDate(now)}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(`Beast Games Wednesday: ${e.title}`)}`,
    e.location ? `LOCATION:${icsText(e.location)}` : null,
    `DESCRIPTION:${icsText([e.description, e.url].filter(Boolean).join("\n\n"))}`,
    `URL:${e.url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.join("\r\n") + "\r\n";
}

export function googleCalendarUrl(e: CalendarEvent) {
  const start = new Date(e.startsAt);
  const end = new Date(start.getTime() + 3 * 3600 * 1000);
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: `Beast Games Wednesday: ${e.title}`,
    dates: `${icsDate(start)}/${icsDate(end)}`,
    details: [e.description, e.url].filter(Boolean).join("\n\n"),
  });
  if (e.location) p.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${p}`;
}

export function directionsUrl(address: string) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
}

// ── Trailer ────────────────────────────────────────────────
/** Extracts a YouTube video id from the usual URL shapes, or null. */
export function youtubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:embed|shorts|live)\/([^/?#]+)/)?.[1] ?? null;
    }
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

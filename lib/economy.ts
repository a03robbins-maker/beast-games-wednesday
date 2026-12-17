// The Beast Bucks economy: pure functions only (no database, no React).
// Unit-tested in economy.test.ts. The database enforces the money rules;
// this file only describes, ranks and jokes about the results.

// ── BeastCredit™ ───────────────────────────────────────────
export const RATINGS = [
  { code: "AAA", title: "Financial Elite", min: 5000 },
  { code: "AA", title: "Suspiciously Competent", min: 2000 },
  { code: "A", title: "Financially Stable", min: 1000 },
  { code: "BBB", title: "Questionable Judgment", min: 500 },
  { code: "CCC", title: "Financial Liability", min: 250 },
  { code: "D", title: "Economic Disaster", min: 100 },
  { code: "F", title: "Government Dependent", min: -Infinity },
] as const;
export type RatingCode = (typeof RATINGS)[number]["code"];

export function ratingFor(balance: number) {
  return RATINGS.find((r) => balance >= r.min)!;
}

const ORDER: RatingCode[] = ["F", "D", "CCC", "BBB", "A", "AA", "AAA"];
export function ratingDelta(from: RatingCode, to: RatingCode) {
  return ORDER.indexOf(to) - ORDER.indexOf(from);
}

/** The notice a player sees after their rating changes. */
export function ratingNotice(from: RatingCode, to: RatingCode) {
  if (to === "AAA" && from !== "AAA") return "BeastCredit suspects insider trading.";
  if (to === "F" && from !== "F") return "Your portfolio has become a humanitarian crisis.";
  const d = ratingDelta(from, to);
  if (d > 0) return "Against all expectations, you have demonstrated financial competence.";
  if (d < 0) return "Your financial decisions have alarmed our analysts.";
  return null;
}

const OUTLOOKS: Record<RatingCode, [string, string]> = {
  AAA: ["Suspiciously bright", "BeastCredit has referred this account to the Securities and Exchange Commission."],
  AA: ["Positive", "Our analysts are unsettled by this level of competence."],
  A: ["Stable", "Unremarkable. In this economy, that is a compliment."],
  BBB: ["Wobbly", "BeastCredit recommends fewer feelings and more research."],
  CCC: ["Concerning", "Past financial incompetence is not indicative of future financial competence."],
  D: ["Bleak", "BeastCredit recommends immediate financial supervision by a responsible adult."],
  F: ["Catastrophic", "Your portfolio is a national security concern."],
};
export function outlookFor(code: RatingCode) {
  const [outlook, quip] = OUTLOOKS[code];
  return { outlook, quip };
}

// ── Federal Reserve + BeastPay copy ────────────────────────
export const BAILOUT_MESSAGES = [
  "FEDERAL BAILOUT APPROVED: Unfortunately, you are too irrelevant to fail.",
  "Emergency liquidity has been injected into your catastrophically mismanaged portfolio.",
  "The government is once again disappointed in your financial decisions.",
  "Taxpayers are furious. Fortunately, there are no taxpayers.",
];
export function bailoutMessage(n: number) {
  return BAILOUT_MESSAGES[Math.abs(n) % BAILOUT_MESSAGES.length];
}

export const MEMOS = [
  "Thoughts and prayers.",
  "For your retirement.",
  "Heard you were struggling.",
  "Emergency financial assistance.",
  "Please don't spend it all in one place.",
  "My condolences on your credit rating.",
  "A modest investment in your recovery.",
];

// ── Wagering ───────────────────────────────────────────────
/** 50% of the opening balance, capped, rounded down to the nearest 50 BB. */
export function allowanceFor(opening: number, pct = 50, cap = 1500) {
  return Math.floor(Math.min((opening * pct) / 100, cap) / 50) * 50;
}

export function wagerSteps(min: number, max: number, step: number, limit: number) {
  const out: number[] = [];
  for (let w = min; w <= Math.min(max, limit); w += step) out.push(w);
  return out;
}

// ── Mega Jackpot ───────────────────────────────────────────
export type Tier = { tier: number; title: string; amount: number; closes_at: string };

export function jackpotState(tiers: Tier[], now = Date.now()) {
  const open = [...tiers].sort((a, b) => a.tier - b.tier).filter((t) => new Date(t.closes_at).getTime() > now);
  const current = open[0] ?? null;
  const next = open[1] ?? null;
  return { current, next, missOut: current ? current.amount - (next?.amount ?? 0) : 0, closed: !current };
}

// ── Contestants ────────────────────────────────────────────
/** Players the show lists as Independent Neutral Contestants: white flag, not their country's. */
const NEUTRAL = new Set(["BY", "RU"]);

/** "US" → 🇺🇸 */
export function flag(code: string | null | undefined) {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return "";
  if (NEUTRAL.has(code.toUpperCase())) return "🏳️";
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export type ParsedContestant = { number: number | null; name: string; country: string | null; country_code: string | null };

/** One contestant per line: "number, name, country, CC" in any order after the
 *  number (tabs or commas). Only the name is required. */
export function parseContestantList(text: string) {
  const rows: ParsedContestant[] = [];
  const errors: string[] = [];
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\t|,|\s+\|\s+/).map((p) => p.trim()).filter(Boolean);
    let number: number | null = null;
    if (/^#?\d{1,4}$/.test(parts[0] ?? "")) number = Number(parts.shift()!.replace("#", ""));
    const ccIdx = parts.findIndex((p, j) => j > 0 && /^[A-Z]{2}$/.test(p));
    const country_code = ccIdx > 0 ? parts.splice(ccIdx, 1)[0] : null;
    const [name, country] = parts;
    if (!name || name.length > 80) {
      errors.push(`Line ${i + 1}: couldn't find a name in "${line.slice(0, 40)}"`);
      continue;
    }
    rows.push({ number, name, country: country?.slice(0, 60) ?? null, country_code });
  }
  return { rows, errors };
}

export type ResultRow = { contestant_id: string; eliminated_episode: number | null; finish_position: number | null };

/** "number or name, episode[, finishing position]" per line. Episode can be
 *  "-" or "safe" to clear a staged elimination. */
export function parseResults(text: string, contestants: { id: string; number: number | null; name: string }[]) {
  const rows: ResultRow[] = [];
  const errors: string[] = [];
  const byNum = new Map(contestants.filter((c) => c.number !== null).map((c) => [String(c.number), c]));
  const byName = new Map(contestants.map((c) => [c.name.toLowerCase(), c]));
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [who, ep, pos] = line.split(/\t|,/).map((p) => p.trim());
    const c = byNum.get((who ?? "").replace("#", "")) ?? byName.get((who ?? "").toLowerCase());
    if (!c) {
      errors.push(`Line ${i + 1}: no contestant "${who}"`);
      continue;
    }
    const clear = !ep || /^(-|safe|active|none)$/i.test(ep);
    const episode = clear ? null : Number(ep.replace(/^ep(isode)?\s*/i, ""));
    if (!clear && (!Number.isInteger(episode) || episode! < 1 || episode! > 99)) {
      errors.push(`Line ${i + 1}: "${ep}" isn't an episode number`);
      continue;
    }
    const position = pos ? Number(pos) : null;
    rows.push({ contestant_id: c.id, eliminated_episode: episode, finish_position: Number.isInteger(position) ? position : null });
  }
  return { rows, errors };
}

/** "1-3, 5" → [1, 2, 3, 5] */
export function parseEpisodes(text: string) {
  const out = new Set<number>();
  for (const part of text.split(/[,\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return null;
    const a = Number(m[1]);
    const b = Number(m[2] ?? m[1]);
    if (a < 1 || b > 99 || b < a || b - a > 30) return null;
    for (let i = a; i <= b; i++) out.add(i);
  }
  return out.size ? [...out].sort((x, y) => x - y) : null;
}

export function formatEpisodes(eps: number[]) {
  const s = [...eps].sort((a, b) => a - b);
  const runs: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    runs.push(i === j ? `${s[i]}` : `${s[i]}–${s[j]}`);
    i = j;
  }
  return `${s.length === 1 ? "Episode" : "Episodes"} ${runs.join(", ")}`;
}

// ── Financial profiles ─────────────────────────────────────
export type LedgerEntry = { user_id: string; amount: number; kind: string; round_id: string | null; created_at: string };
export type Player = { id: string; name: string; avatar_url: string | null; joined_at: string };
export type Snapshot = { batch: number; user_id: string; balance: number; rating: string };
export type BoardTicket = { user_id: string; jackpot: number; title: string; tier: number; status: string | null; contestant: string | null; created_at: string };

const BETTING = new Set(["prediction", "survival"]);

export type Profile = Player & {
  balance: number;
  rating: (typeof RATINGS)[number];
  bettingProfit: number;
  bailouts: number;
  assistance: number;
  given: number;
  received: number;
  jackpotWon: number;
  nights: number;
  snackRuns: number;
  change: number | null;
  losingWagers: number;
  worstRound: number;
  comeback: number;
  ticket: BoardTicket | null;
  rank: number;
  crown: boolean;
};

export function buildProfiles(players: Player[], ledger: LedgerEntry[], snapshots: Snapshot[], board: BoardTicket[]): Profile[] {
  const latest = Math.max(0, ...snapshots.map((s) => s.batch));
  const prev = new Map(snapshots.filter((s) => s.batch === latest - 1).map((s) => [s.user_id, s.balance]));
  const out = players.map((p) => {
    const rows = ledger.filter((l) => l.user_id === p.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const sum = (f: (l: LedgerEntry) => boolean) => rows.filter(f).reduce((n, l) => n + l.amount, 0);
    const balance = sum(() => true);
    const bets = rows.filter((l) => BETTING.has(l.kind));
    const perRound = new Map<string, number>();
    for (const b of bets) perRound.set(b.round_id ?? "legacy", (perRound.get(b.round_id ?? "legacy") ?? 0) + b.amount);
    // Largest rise of cumulative betting profit above its previous low.
    let cum = 0, low = 0, comeback = 0;
    for (const b of bets) {
      cum += b.amount;
      low = Math.min(low, cum);
      comeback = Math.max(comeback, cum - low);
    }
    const prevBal = prev.get(p.id);
    return {
      ...p,
      balance,
      rating: ratingFor(balance),
      bettingProfit: bets.reduce((n, l) => n + l.amount, 0),
      bailouts: rows.filter((l) => l.kind === "bailout").length,
      assistance: sum((l) => l.kind === "bailout"),
      given: -sum((l) => l.kind === "transfer" && l.amount < 0),
      received: sum((l) => l.kind === "transfer" && l.amount > 0),
      jackpotWon: sum((l) => l.kind === "jackpot"),
      // Each tick adds a positive bonus row and each untick a negative one.
      nights: rows.filter((l) => l.kind === "attendance").reduce((n, l) => n + Math.sign(l.amount), 0),
      snackRuns: rows.filter((l) => l.kind === "snacks").reduce((n, l) => n + Math.sign(l.amount), 0),
      change: latest > 1 && prevBal !== undefined ? balance - prevBal : null,
      losingWagers: -bets.filter((l) => l.amount < 0).reduce((n, l) => n + l.amount, 0),
      worstRound: Math.min(0, ...perRound.values()),
      comeback: low < 0 ? comeback : 0,
      ticket: board.find((t) => t.user_id === p.id) ?? null,
      rank: 0,
      crown: false,
    };
  });
  out.sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
  const allTied = out.length > 1 && out.every((p) => p.balance === out[0].balance);
  for (const p of out) {
    p.rank = 1 + out.filter((o) => o.balance > p.balance).length;
    p.crown = p.rank === 1 && !allTied && out.length > 1;
  }
  return out;
}

export function ticketLabel(t: BoardTicket | null) {
  if (!t) return { text: "No ticket", tone: "muted" as const };
  if (t.status === "winner") return { text: `WON ${t.jackpot.toLocaleString("en-US")}`, tone: "gold" as const };
  if (t.status === "eliminated") return { text: "Collapsed", tone: "bad" as const };
  // Someone else's ticket before the finale: amount only, pick and status sealed.
  if (t.status === null) return { text: `${t.jackpot.toLocaleString("en-US")} 🔒 sealed`, tone: "muted" as const };
  return { text: `${t.jackpot.toLocaleString("en-US")} alive`, tone: "good" as const };
}

// ── End-of-season awards ───────────────────────────────────
export type Award = { key: string; title: string; blurb: string; winners: string[]; value: string };

function top<T>(rows: T[], score: (r: T) => number, keep: (v: number) => boolean) {
  const best = Math.max(...rows.map(score));
  if (!rows.length || !Number.isFinite(best) || !keep(best)) return { names: [] as T[], best };
  return { names: rows.filter((r) => score(r) === best), best };
}

export function computeAwards(profiles: Profile[]): Award[] {
  const n = (v: number) => `${Math.round(v).toLocaleString("en-US")} BB`;
  const names = (rs: Profile[]) => rs.map((r) => r.name);
  const billionaire = top(profiles, (p) => p.balance, () => true);
  const wolf = top(profiles, (p) => p.bettingProfit, (v) => v > 0);
  const winners = profiles.filter((p) => p.ticket?.status === "winner");
  const oracle = top(winners, (p) => -(p.ticket!.tier * 1e13 + new Date(p.ticket!.created_at).getTime()), () => true);
  const gov = top(profiles, (p) => p.bailouts, (v) => v > 0);
  const menace = top(profiles, (p) => p.losingWagers, (v) => v > 0);
  const comeback = top(profiles, (p) => p.comeback, (v) => v > 0);
  const paper = top(profiles, (p) => -p.worstRound, (v) => v > 0);
  const phil = top(profiles, (p) => p.given, (v) => v > 0);
  const regular = top(profiles, (p) => p.nights, (v) => v > 0);
  const snacker = top(profiles, (p) => p.snackRuns, (v) => v > 0);
  return [
    { key: "billionaire", title: "The Beast Billionaire", blurb: "Highest final balance. Overall champion.", winners: names(billionaire.names), value: n(billionaire.best) },
    { key: "wolf", title: "The Wolf of Beast Street", blurb: "Highest lifetime betting profit.", winners: names(wolf.names), value: n(wolf.best) },
    { key: "oracle", title: "The Oracle", blurb: "Earliest correct Mega Jackpot pick.", winners: names(oracle.names), value: oracle.names[0]?.ticket?.title ?? "" },
    { key: "gov", title: "The Government's Favorite Citizen", blurb: "Most federal bailouts.", winners: names(gov.names), value: `${gov.best} bailouts` },
    { key: "menace", title: "The Financial Menace", blurb: "Largest total losing wagers.", winners: names(menace.names), value: n(menace.best) },
    { key: "comeback", title: "The Comeback Kid", blurb: "Biggest betting recovery from a low.", winners: names(comeback.names), value: n(comeback.best) },
    { key: "paper", title: "The Paper Hands Award", blurb: "Worst single-round betting loss.", winners: names(paper.names), value: n(-paper.best) },
    { key: "philanthropist", title: "The Philanthropist", blurb: "Most Beast Bucks donated via BeastPay.", winners: names(phil.names), value: n(phil.best) },
    { key: "attendance", title: "Perfect Attendance", blurb: "Showed up to the most watch nights.", winners: names(regular.names), value: `${regular.best} night${regular.best === 1 ? "" : "s"}` },
    { key: "snacks", title: "The Snack Tycoon", blurb: "Brought snacks the most times.", winners: names(snacker.names), value: `${snacker.best} snack run${snacker.best === 1 ? "" : "s"}` },
  ];
}

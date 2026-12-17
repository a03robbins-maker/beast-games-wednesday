import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getProfiles } from "@/lib/data";
import { formatEpisodes, ratingDelta, type RatingCode } from "@/lib/economy";
import { mergeEdition } from "@/lib/journal-merge";
import type { Contestant, Prediction, Question, Round, SurvivalBet } from "@/lib/types";

// The Beast Street Journal. Numbers come from the database (published data
// only); the AI writes commentary around them and nothing else. If the AI is
// unavailable, a template edition is used, so the game never depends on it.

export type JournalStats = {
  round: string;
  episodes: string;
  players: number;
  totalWagered: number;
  netResult: number;
  eliminated: string[];
  investor: { name: string; net: number } | null;
  disaster: { name: string; net: number } | null;
  biggestBets: { player: string; on: string; wager: number; outcome: string }[];
  movers: { name: string; from: number; to: number }[];
  creditChanges: { name: string; from: string; to: string }[];
  bailouts: { name: string; amount: number }[];
  jackpotCasualties: { name: string; pick: string; jackpot: number }[];
  transfers: { from: string; to: string; amount: number; memo: string | null }[];
  powerRankings: { rank: number; name: string; balance: number; rating: string }[];
};

export async function buildStats(supabase: SupabaseClient, roundId: string): Promise<JournalStats | null> {
  const { data: round } = await supabase.from("betting_rounds").select("*").eq("id", roundId).maybeSingle<Round>();
  if (!round || round.status !== "settled") return null;
  const [profiles, { data: bets }, { data: qs }, { data: cs }, { data: entries }, { data: transfers }, { data: tickets }, { data: snaps }] =
    await Promise.all([
      getProfiles(supabase),
      supabase.from("survival_bets").select("*").eq("round_id", roundId).returns<SurvivalBet[]>(),
      supabase.from("questions").select("*").eq("round_id", roundId).returns<Question[]>(),
      supabase.from("contestants").select("*").returns<Contestant[]>(),
      supabase.from("round_entries").select("user_id, bailout").eq("round_id", roundId),
      supabase.from("transfers").select("from_user, to_user, amount, memo").eq("round_key", roundId),
      supabase.from("jackpot_tickets").select("user_id, contestant_id, jackpot"),
      supabase.from("balance_snapshots").select("batch, user_id, balance, rating").order("batch", { ascending: false }).limit(2000),
    ]);
  const qIds = (qs ?? []).map((q) => q.id);
  const { data: preds } = qIds.length
    ? await supabase.from("predictions").select("*").in("question_id", qIds).returns<Prediction[]>()
    : { data: [] as Prediction[] };

  const name = (id: string) => profiles.find((p) => p.id === id)?.name ?? "A mystery investor";
  const cName = (id: string) => (cs ?? []).find((c) => c.id === id)?.name ?? "someone";
  const minEp = Math.min(...round.episodes);
  const maxEp = Math.max(...round.episodes);
  const outThisRound = (cs ?? []).filter((c) => c.status === "eliminated" && c.eliminated_episode != null &&
    c.eliminated_episode >= minEp && c.eliminated_episode <= maxEp);

  const settled = [
    ...(bets ?? []).map((b) => ({ user: b.user_id, on: `${cName(b.contestant_id)} survives`, wager: b.wager, outcome: b.outcome ?? "void" })),
    ...(preds ?? []).map((p) => {
      const q = (qs ?? []).find((x) => x.id === p.question_id)!;
      return { user: p.user_id, on: `${q.prompt}: ${q.options[p.option_index]}`, wager: p.wager, outcome: p.outcome ?? "void" };
    }),
  ].filter((b) => b.outcome !== "void");
  const net = new Map<string, number>();
  for (const b of settled) net.set(b.user, (net.get(b.user) ?? 0) + (b.outcome === "won" ? b.wager : -b.wager));
  const byNet = [...net.entries()].sort((a, b) => b[1] - a[1]);

  // Rank and rating movement between the last two snapshots.
  const batches = [...new Set((snaps ?? []).map((s) => s.batch))].sort((a, b) => b - a);
  const rankAt = (batch: number | undefined) => {
    const rows = (snaps ?? []).filter((s) => s.batch === batch);
    return new Map(rows.map((r) => [r.user_id, { rank: 1 + rows.filter((o) => o.balance > r.balance).length, rating: r.rating as RatingCode }]));
  };
  const now = rankAt(batches[0]);
  const before = rankAt(batches[1]);
  const movers = [...now.entries()]
    .filter(([id]) => before.has(id) && before.get(id)!.rank !== now.get(id)!.rank)
    .map(([id, v]) => ({ name: name(id), from: before.get(id)!.rank, to: v.rank }))
    .sort((a, b) => Math.abs(b.from - b.to) - Math.abs(a.from - a.to)).slice(0, 5);
  const creditChanges = [...now.entries()]
    .filter(([id]) => before.has(id) && ratingDelta(before.get(id)!.rating, now.get(id)!.rating) !== 0)
    .map(([id, v]) => ({ name: name(id), from: before.get(id)!.rating, to: v.rating }));

  return {
    round: round.name,
    episodes: formatEpisodes(round.episodes),
    players: profiles.length,
    totalWagered: settled.reduce((n, b) => n + b.wager, 0),
    netResult: settled.reduce((n, b) => n + (b.outcome === "won" ? b.wager : -b.wager), 0),
    eliminated: outThisRound.map((c) => c.name),
    investor: byNet[0] && byNet[0][1] > 0 ? { name: name(byNet[0][0]), net: byNet[0][1] } : null,
    disaster: byNet.at(-1) && byNet.at(-1)![1] < 0 ? { name: name(byNet.at(-1)![0]), net: byNet.at(-1)![1] } : null,
    biggestBets: [...settled].sort((a, b) => b.wager - a.wager).slice(0, 3)
      .map((b) => ({ player: name(b.user), on: b.on, wager: b.wager, outcome: b.outcome })),
    movers,
    creditChanges,
    bailouts: (entries ?? []).filter((e) => e.bailout > 0).map((e) => ({ name: name(e.user_id), amount: e.bailout })),
    jackpotCasualties: (tickets ?? []).filter((t) => outThisRound.some((c) => c.id === t.contestant_id))
      .map((t) => ({ name: name(t.user_id), pick: cName(t.contestant_id), jackpot: t.jackpot })),
    transfers: (transfers ?? []).map((t) => ({ from: name(t.from_user), to: name(t.to_user), amount: t.amount, memo: t.memo })),
    powerRankings: profiles.slice(0, 5).map((p) => ({ rank: p.rank, name: p.name, balance: p.balance, rating: p.rating.code })),
  };
}

const bb = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US")} BB`;

/** A complete edition from templates alone: no AI, no network. */
export function templateEdition(s: JournalStats) {
  const headline = s.disaster && s.investor
    ? `${s.investor.name.toUpperCase()} PROSPERS AS ${s.disaster.name.toUpperCase()} LOSES ${bb(-s.disaster.net)}`
    : s.eliminated.length
      ? `${s.eliminated.length} ELIMINATED; MARKETS REACT WITH PREDICTABLE HYSTERIA`
      : `MARKETS CLOSE ${s.round.toUpperCase()} IN A STATE OF CONTROLLED PANIC`;
  const sec = (title: string, lines: string[]) => (lines.length ? `## ${title}\n\n${lines.join("\n")}` : "");
  const body = [
    sec("Market recap", [
      `${s.round} (${s.episodes}) is in the books. Investors wagered ${bb(s.totalWagered)} and the market as a whole finished ${bb(s.netResult)}.`
        + (s.eliminated.length ? ` Departing the competition: ${s.eliminated.join(", ")}.` : " Nobody was eliminated, to the visible frustration of several short sellers."),
    ]),
    sec("Investor of the Week", s.investor ? [`${s.investor.name}, up ${bb(s.investor.net)}. BeastCredit has opened an inquiry.`] : []),
    sec("Disaster of the Week", s.disaster ? [`${s.disaster.name}, down ${bb(-s.disaster.net)}. Thoughts and prayers.`] : []),
    sec("Biggest bets", s.biggestBets.map((b) => `• ${b.player}: ${bb(b.wager)} on ${b.on}. ${b.outcome === "won" ? "Paid out." : "Gone."}`)),
    sec("Movers", s.movers.map((m) => `• ${m.name}: ${m.from} → ${m.to}`)),
    sec("BeastCredit actions", s.creditChanges.map((c) => `• ${c.name}: ${c.from} → ${c.to}`)),
    sec("Federal Reserve", s.bailouts.map((b) => `• ${b.name} received ${bb(b.amount)}. Taxpayers are furious. Fortunately, there are no taxpayers.`)),
    sec("Jackpot casualties", s.jackpotCasualties.map((j) => `• ${j.name}'s ${bb(j.jackpot)} ticket on ${j.pick}. A retirement plan has collapsed.`)),
    sec("BeastPay", s.transfers.map((t) => `• ${t.from} → ${t.to}: ${t.amount} BB${t.memo ? ` ("${t.memo}")` : ""}`)),
    sec("Power rankings", s.powerRankings.map((p) => `${p.rank}. ${p.name} — ${bb(p.balance)} (${p.rating})`)),
    sec("Outlook", ["Past financial incompetence is not indicative of future financial competence."]),
  ].filter(Boolean).join("\n\n");
  return { headline: headline.slice(0, 200), body };
}

const SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string", description: "A tabloid financial-newspaper headline, max 110 characters." },
    body: { type: "string", description: "The edition text." },
  },
  required: ["headline", "body"],
  additionalProperties: false,
} as const;

const SYSTEM = `You write the Beast Street Journal, a satirical financial newspaper for a friend group's Beast Games watch-party betting game. The currency is Beast Bucks (BB), worth $0.00.
Voice: deadpan Wall Street Journal parody, outrageous but affectionate. Roast decisions, never people's real lives, looks or identities. Keep it PG-13 and short (350–550 words).
Use ONLY the facts and numbers in the JSON you are given. Never invent results, eliminations, bets, amounts, players or rankings. If a section has no data, skip it.
Format the body as plain text. Start each section with a line "## <Section name>" followed by a blank line. Sections, in order, when there is data: Market recap, Investor of the Week, Disaster of the Week, Biggest bets, Movers, BeastCredit actions, Federal Reserve, Jackpot casualties, BeastPay, Power rankings, Outlook.`;

/** Commentary from Claude. Throws on any failure; the caller falls back. */
export async function aiEdition(s: JournalStats) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set.");
  const client = new Anthropic({ timeout: 90_000, maxRetries: 1 });
  const response = await client.beta.messages.create({
    model: process.env.JOURNAL_MODEL || "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    output_config: { format: { type: "json_schema", schema: SCHEMA } },
    messages: [{ role: "user", content: `Write this week's edition from these statistics:\n\n${JSON.stringify(s, null, 2)}` }],
  });
  if (response.stop_reason === "refusal") throw new Error("The model declined to write this edition.");
  const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")?.text;
  if (!text) throw new Error("Empty response.");
  const out = JSON.parse(text) as { headline: string; body: string };
  if (!out.headline || !out.body) throw new Error("Incomplete response.");
  return { headline: out.headline.slice(0, 200), body: out.body.slice(0, 20000) };
}

/** Draft (or redraft) the edition for a settled round. Never throws. */
export async function draftEdition(supabase: SupabaseClient, roundId: string, opts: { overwrite: boolean }) {
  try {
    const { data: existing } = await supabase.from("journal_editions").select("id, status, source, headline, body")
      .eq("round_id", roundId).maybeSingle<{ id: string; status: string; source: string; headline: string; body: string }>();
    // A hand-written edition is never overwritten: the recap is merged in below it.
    const manual = existing?.source === "manual";
    if (existing && !opts.overwrite && !manual) return { ok: true as const, note: "already drafted" };
    if (existing?.status === "published" && opts.overwrite && !manual) {
      return { ok: false as const, note: "Unpublish this edition before regenerating it." };
    }
    const stats = await buildStats(supabase, roundId);
    if (!stats) return { ok: false as const, note: "Round is not settled yet." };
    let edition = templateEdition(stats);
    let source: "ai" | "template" = "template";
    let note = "Written from templates (AI unavailable).";
    try {
      edition = await aiEdition(stats);
      source = "ai";
      note = "Written by AI.";
    } catch (e) {
      console.error("Beast Street Journal AI failed; using the template edition.", e instanceof Error ? e.message : e);
    }
    if (existing && manual) {
      const { error } = await supabase.from("journal_editions").update({
        body: mergeEdition(existing.body, edition.headline, edition.body), stats, updated_at: new Date().toISOString(),
      }).eq("id", existing.id);
      if (error) return { ok: false as const, note: error.message };
      return { ok: true as const, note: `${note} Added below your hand-written edition.` };
    }
    const row = { round_id: roundId, ...edition, source, stats, status: "draft", updated_at: new Date().toISOString() };
    const { error } = existing
      ? await supabase.from("journal_editions").update(row).eq("id", existing.id)
      : await supabase.from("journal_editions").insert(row);
    if (error) return { ok: false as const, note: error.message };
    return { ok: true as const, note };
  } catch (e) {
    return { ok: false as const, note: e instanceof Error ? e.message : "Journal generation failed." };
  }
}

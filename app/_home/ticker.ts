import type { SupabaseClient } from "@supabase/supabase-js";
import { buildTicker, type Ranked } from "@/lib/season";
import { formatShortDate, formatTime } from "@/lib/format";
import type { Contestant, Question, WatchEvent } from "@/lib/types";

/** Breaking news from real events (announcements, settlements,
 *  eliminations, the standings) plus a few evergreen jokes. */
export async function tickerItems(supabase: SupabaseClient, standings: Ranked[], next: WatchEvent | null) {
  const [{ data: ann }, { data: out }, { data: resolved }, going] = await Promise.all([
    supabase.from("announcements").select("body").order("created_at", { ascending: false }).limit(3),
    supabase.from("contestants").select("number, name").eq("eliminated", true)
      .order("eliminated_at", { ascending: false }).limit(3).returns<Pick<Contestant, "number" | "name">[]>(),
    supabase.from("questions").select("id, prompt, options, correct_option").eq("status", "resolved")
      .order("resolved_at", { ascending: false }).limit(3).returns<Pick<Question, "id" | "prompt" | "options" | "correct_option">[]>(),
    next
      ? supabase.from("attendance").select("*", { count: "exact", head: true }).eq("event_id", next.id).eq("rsvp", "going").then((r) => r.count ?? 0)
      : Promise.resolve(0),
  ]);

  const ids = (resolved ?? []).map((q) => q.id);
  const { data: preds } = ids.length
    ? await supabase.from("predictions").select("question_id, outcome").in("question_id", ids)
    : { data: [] as { question_id: string; outcome: string | null }[] };

  const leader = standings.find((s) => s.rank === 1 && s.crown);
  return buildTicker({
    announcements: (ann ?? []).map((a) => a.body as string),
    leaderName: leader?.display_name ?? null,
    eliminated: out ?? [],
    resolved: (resolved ?? []).map((q) => ({
      prompt: q.prompt,
      answer: q.correct_option === null ? "?" : q.options[q.correct_option],
      winners: (preds ?? []).filter((p) => p.question_id === q.id && p.outcome === "won").length,
      losers: (preds ?? []).filter((p) => p.question_id === q.id && p.outcome === "lost").length,
    })),
    bailouts: standings.reduce((n, s) => n + s.bailouts, 0),
    nextEvent: next ? { title: next.title, when: `${formatShortDate(next.starts_at)} at ${formatTime(next.starts_at)}`, going } : null,
  });
}

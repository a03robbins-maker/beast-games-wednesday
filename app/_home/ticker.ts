import type { SupabaseClient } from "@supabase/supabase-js";
import { buildTicker } from "@/lib/season";
import { formatShortDate, formatTime } from "@/lib/format";
import type { Contestant, Question, WatchEvent } from "@/lib/types";

/** Breaking news from real events (announcements, settlements,
 *  eliminations, the standings) plus a few evergreen jokes. */
export async function tickerItems(
  supabase: SupabaseClient,
  info: { leaderName: string | null; bailouts: number; headline: string | null },
  next: WatchEvent | null,
) {
  const [{ data: ann }, { data: out }, { data: resolved }, going] = await Promise.all([
    supabase.from("announcements").select("body").order("created_at", { ascending: false }).limit(3),
    supabase.from("contestants").select("number, name").eq("status", "eliminated")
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

  return buildTicker({
    headline: info.headline,
    announcements: (ann ?? []).map((a) => a.body as string),
    leaderName: info.leaderName,
    eliminated: out ?? [],
    resolved: (resolved ?? []).map((q) => ({
      prompt: q.prompt,
      answer: q.correct_option === null ? "?" : q.options[q.correct_option],
      winners: (preds ?? []).filter((p) => p.question_id === q.id && p.outcome === "won").length,
      losers: (preds ?? []).filter((p) => p.question_id === q.id && p.outcome === "lost").length,
    })),
    bailouts: info.bailouts,
    nextEvent: next ? { title: next.title, when: `${formatShortDate(next.starts_at)} at ${formatTime(next.starts_at)}`, going } : null,
  });
}

import type { SupabaseClient } from "@supabase/supabase-js";

/** Members (not removed) with no bet in this round yet. */
export async function nonBettors(supabase: SupabaseClient, roundId: string) {
  const [{ data: people }, { data: surv }, { data: qs }] = await Promise.all([
    supabase.from("profiles").select("id, email, display_name, removed_at"),
    supabase.from("survival_bets").select("user_id").eq("round_id", roundId),
    supabase.from("questions").select("id").eq("round_id", roundId),
  ]);
  const qIds = (qs ?? []).map((q) => q.id);
  const { data: preds } = qIds.length
    ? await supabase.from("predictions").select("user_id").in("question_id", qIds)
    : { data: [] as { user_id: string }[] };
  const bet = new Set([...(surv ?? []), ...(preds ?? [])].map((b) => b.user_id));
  return (people ?? []).filter((p) => !p.removed_at && p.email && !bet.has(p.id));
}

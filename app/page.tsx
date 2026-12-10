import { getCurrentUser } from "@/lib/auth";
import { getEvents, getSettings, getStandings, getWallet } from "@/lib/data";
import { pickNextEvent, youtubeId } from "@/lib/season";
import type { Contestant } from "@/lib/types";
import { Arena } from "./_home/Arena";
import { Hub } from "./_home/Hub";
import { tickerItems } from "./_home/ticker";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { supabase, user, profile } = await getCurrentUser();
  const now = Date.now();
  const [events, settings] = await Promise.all([getEvents(supabase), getSettings(supabase)]);
  const next = pickNextEvent(events, now);

  if (!user) {
    const { data: faces } = await supabase.rpc("public_faces");
    return <Arena next={next} faces={(faces ?? []) as string[]} trailerId={youtubeId(settings.trailer_url)} now={now} />;
  }

  const weekAgo = new Date(now - 7 * 864e5).toISOString();
  const [wallet, standings, { data: pick }, openBets, { count: bailouts }] = await Promise.all([
    getWallet(supabase),
    getStandings(supabase),
    supabase.from("champion_picks").select("contestants(name, eliminated)").eq("user_id", user.id)
      .maybeSingle<{ contestants: Pick<Contestant, "name" | "eliminated"> | null }>(),
    supabase.from("questions").select("*", { count: "exact", head: true }).eq("status", "open")
      .gt("locks_at", new Date(now).toISOString()).then((r) => r.count ?? 0),
    supabase.from("ledger").select("*", { count: "exact", head: true }).eq("user_id", user.id)
      .eq("kind", "bailout").gte("created_at", weekAgo),
  ]);
  const ticker = await tickerItems(supabase, standings, next);
  const name = profile?.display_name || user.email?.split("@")[0] || "Contestant";

  return (
    <>
      {error === "admins-only" && <p className="error center">That page is for admins only.</p>}
      <Hub
        name={name}
        avatarUrl={profile?.avatar_url ?? null}
        wallet={wallet}
        me={standings.find((s) => s.user_id === user.id)}
        players={standings.length}
        next={next}
        ticker={ticker}
        openBets={openBets}
        championName={pick?.contestants?.name ?? null}
        championOut={!!pick?.contestants?.eliminated}
        bailedOut={(bailouts ?? 0) > 0}
        now={now}
      />
    </>
  );
}

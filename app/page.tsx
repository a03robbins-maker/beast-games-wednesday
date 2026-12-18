import { getCurrentUser } from "@/lib/auth";
import {
  currentRound, getActivity, getEvents, getLatestJournal, getMyRound, getProfiles, getRounds, getSettings, getTiers,
  getWallet, roundAccepting, touchOpenRounds,
} from "@/lib/data";
import { bailoutMessage, jackpotState, ratingNotice, type RatingCode } from "@/lib/economy";
import { pickNextEvent, youtubeId } from "@/lib/season";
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

  // The lock sweep (picks + hedge alerts for rounds that just locked) only writes the feed,
  // so the round list can load alongside it. The feed itself is read after both.
  const [, rounds] = await Promise.all([supabase.rpc("sweep_round_locks"), getRounds(supabase)]);
  await touchOpenRounds(supabase, rounds, now);
  const round = currentRound(rounds, now);
  const [wallet, profiles, activity, journal, tiers, mr, { data: snaps }] = await Promise.all([
    getWallet(supabase),
    getProfiles(supabase),
    getActivity(supabase, 8),
    getLatestJournal(supabase),
    getTiers(supabase),
    round ? getMyRound(supabase, round.id) : Promise.resolve(null),
    supabase.from("balance_snapshots").select("batch, rating, created_at").eq("user_id", user.id)
      .order("batch", { ascending: false }).limit(2),
  ]);
  const me = profiles.find((p) => p.id === user.id);
  const leader = profiles.find((p) => p.crown);
  const ticker = await tickerItems(supabase, {
    leaderName: leader?.name ?? null,
    bailouts: profiles.reduce((n, p) => n + p.bailouts, 0),
    headline: journal?.headline ?? null,
  }, next);
  const name = profile?.display_name || user.email?.split("@")[0] || "Contestant";

  // Personal notices (all from published data).
  const notices: { tone: "gold" | "bad" | ""; text: string }[] = [];
  if (mr && mr.bailout > 0) notices.push({ tone: "gold", text: `🏦 ${bailoutMessage(me?.bailouts ?? 0)} +${mr.bailout} BB.` });
  const [latest, prev] = (snaps ?? []) as { rating: RatingCode; created_at: string }[];
  if (latest && prev && now - new Date(latest.created_at).getTime() < 8 * 864e5) {
    const n = ratingNotice(prev.rating, latest.rating);
    if (n) notices.push({ tone: n.includes("alarmed") || n.includes("crisis") ? "bad" : "gold", text: `${n.includes("alarmed") || n.includes("crisis") ? "📉" : "📈"} BeastCredit: ${prev.rating} → ${latest.rating}. ${n}` });
  }
  if (me?.ticket?.status === "eliminated" && !settings.winner_declared_at) {
    notices.push({ tone: "bad", text: "🕯️ Your Mega Jackpot pick has been eliminated. Your retirement plan has officially collapsed." });
  }

  const jp = jackpotState(tiers, now);
  return (
    <>
      {error === "admins-only" && <p className="error center">That page is for admins only.</p>}
      <Hub
        name={name}
        avatarUrl={profile?.avatar_url ?? null}
        wallet={wallet}
        me={me}
        players={profiles.length}
        next={next}
        ticker={ticker}
        round={round ? { name: round.name, accepting: roundAccepting(round, now), closes_at: round.closes_at, opens_at: round.opens_at, bets: mr?.bets ?? 0 } : null}
        jackpot={{ open: jp.current?.amount ?? null, closes_at: jp.current?.closes_at ?? null }}
        notices={notices}
        activity={activity}
        headline={journal ? { id: journal.id, text: journal.headline } : null}
        seasonOver={!!settings.winner_declared_at}
        holiday={settings.break_starts_at && settings.break_back_at && now >= new Date(settings.break_starts_at).getTime() && now < new Date(settings.break_back_at).getTime()
          ? { label: settings.break_label || "🎄 Christmas break", back_at: settings.break_back_at } : null}
        now={now}
      />
    </>
  );
}

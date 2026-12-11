import {
  buildProfiles, type BoardTicket, type LedgerEntry, type Player, type Snapshot,
} from "@/lib/economy";
import type { Activity, JackpotTier, Journal, MyRound, Round } from "@/lib/types";

import type { SupabaseClient } from "@supabase/supabase-js";
import { rankStandings, type Standing } from "@/lib/season";
import type { Settings, Wallet, WatchEvent } from "@/lib/types";

// Shared reads. Every query runs as the signed-in user, so RLS applies.

export const DEFAULT_SETTINGS: Settings = {
  champion_locks_at: "2026-12-24T00:00:00Z",
  trailer_url: null,
  winner_contestant_id: null,
  winner_declared_at: null,
};

export async function getSettings(supabase: SupabaseClient): Promise<Settings> {
  const { data } = await supabase.from("season_settings").select("*").eq("id", 1).maybeSingle<Settings>();
  return data ?? DEFAULT_SETTINGS;
}

export async function getWallet(supabase: SupabaseClient): Promise<Wallet> {
  const { data } = await supabase.rpc("my_wallet");
  const row = (Array.isArray(data) ? data[0] : data) as Wallet | undefined;
  return row ?? { balance: 0, pending: 0, available: 0 };
}

export async function getStandings(supabase: SupabaseClient) {
  const { data } = await supabase.rpc("leaderboard");
  return rankStandings(((data ?? []) as Standing[]).map((r) => ({ ...r, display_name: r.display_name || "Mystery Player" })));
}

export async function getEvents(supabase: SupabaseClient) {
  const { data } = await supabase.from("events").select("*").order("starts_at").returns<WatchEvent[]>();
  return data ?? [];
}

/** Readable message from a Supabase/Postgres error, safe to show in the URL. */
export function errorText(e: { message?: string } | null | undefined, fallback = "Something went wrong.") {
  return (e?.message || fallback).slice(0, 160);
}

// ── Beast Bucks economy reads ──────────────────────────────
export async function getRounds(supabase: SupabaseClient) {
  const { data } = await supabase.from("betting_rounds").select("*").order("created_at", { ascending: false }).returns<Round[]>();
  return data ?? [];
}

export function roundAccepting(r: Round, now = Date.now()) {
  return r.status === "open" && !r.paused && !!r.opens_at && new Date(r.opens_at).getTime() <= now &&
    (!r.closes_at || new Date(r.closes_at).getTime() > now);
}

/** The round players care about now: an open one taking bets, else the next
 *  scheduled one, else the latest open (awaiting results), else none. */
export function currentRound(rounds: Round[], now = Date.now()) {
  const open = rounds.filter((r) => r.status === "open");
  const t = (s: string | null) => (s ? new Date(s).getTime() : Infinity);
  return (
    open.find((r) => roundAccepting(r, now)) ??
    open.filter((r) => t(r.opens_at) > now).sort((a, b) => t(a.opens_at) - t(b.opens_at))[0] ??
    open.sort((a, b) => t(b.opens_at) - t(a.opens_at))[0] ??
    null
  );
}

/** Also triggers the round's opening snapshot (Fed top-up + allowance). */
export async function getMyRound(supabase: SupabaseClient, roundId: string): Promise<MyRound | null> {
  const { data } = await supabase.rpc("my_round", { p_round: roundId });
  return ((Array.isArray(data) ? data[0] : data) as MyRound | undefined) ?? null;
}

/** Make sure every round that has opened has taken its snapshot, so bailouts
 *  land when a round opens even if nobody has visited the bets page yet. */
export async function touchOpenRounds(supabase: SupabaseClient, rounds: Round[], now = Date.now()) {
  const opened = rounds.filter((r) => r.status === "open" && r.opens_at && new Date(r.opens_at).getTime() <= now);
  await Promise.all(opened.map((r) => getMyRound(supabase, r.id)));
}

export async function getTiers(supabase: SupabaseClient) {
  const { data } = await supabase.from("jackpot_tiers").select("*").order("tier").returns<JackpotTier[]>();
  return data ?? [];
}

export async function getProfiles(supabase: SupabaseClient) {
  const [{ data: people }, { data: ledger }, { data: snaps }, { data: board }] = await Promise.all([
    supabase.from("profiles").select("id, display_name, avatar_url, created_at"),
    supabase.rpc("economy_ledger"),
    supabase.from("balance_snapshots").select("batch, user_id, balance, rating").order("batch"),
    supabase.rpc("jackpot_board"),
  ]);
  const players: Player[] = (people ?? []).map((p) => ({
    id: p.id,
    name: p.display_name || "Mystery Player",
    avatar_url: p.avatar_url,
    joined_at: p.created_at,
  }));
  return buildProfiles(players, (ledger ?? []) as LedgerEntry[], (snaps ?? []) as Snapshot[], (board ?? []) as BoardTicket[]);
}

export async function getActivity(supabase: SupabaseClient, limit = 12) {
  const { data } = await supabase.from("activity").select("*").order("created_at", { ascending: false }).order("id", { ascending: false })
    .limit(limit).returns<Activity[]>();
  return data ?? [];
}

export async function getLatestJournal(supabase: SupabaseClient) {
  const { data } = await supabase.from("journal_editions").select("*").eq("status", "published")
    .order("published_at", { ascending: false }).limit(1).maybeSingle<Journal>();
  return data;
}

export type SpoilerShield = { round: Round };

/** The spoiler shield is up when the latest settled (non-practice) round has
 *  results the member may not have watched: they weren't at (or RSVP'd going
 *  to) that round's party, joined before it settled, and haven't tapped
 *  "I've watched". Admins are never shielded. */
export async function getSpoilerShield(
  supabase: SupabaseClient,
  user: { id: string },
  profile: { is_admin: boolean; created_at: string } | null,
): Promise<SpoilerShield | null> {
  if (!profile || profile.is_admin) return null;
  const { data: round } = await supabase.from("betting_rounds").select("*")
    .eq("status", "settled").eq("practice", false)
    .order("settled_at", { ascending: false }).limit(1).maybeSingle<Round>();
  if (!round?.settled_at || new Date(profile.created_at) >= new Date(round.settled_at)) return null;
  const [{ data: reveal }, { data: att }] = await Promise.all([
    supabase.from("spoiler_reveals").select("round_id").eq("user_id", user.id).eq("round_id", round.id).maybeSingle(),
    round.event_id
      ? supabase.from("attendance").select("rsvp, attended").eq("user_id", user.id).eq("event_id", round.event_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (reveal) return null;
  if (att && (att.attended || att.rsvp === "going")) return null;
  return { round };
}

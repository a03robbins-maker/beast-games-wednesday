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

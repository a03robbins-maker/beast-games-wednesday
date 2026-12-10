import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import { MESSAGES } from "@/lib/season";
import type { Contestant, Profile } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { Confetti } from "@/components/Confetti";
import { Countdown } from "@/components/Countdown";
import { ContestantFace } from "./ContestantCard";
import { Picker } from "./Picker";

export const metadata = { title: "Who wins it all?" };
export const dynamic = "force-dynamic";

type PickRow = { user_id: string; contestant_id: string; profiles: Pick<Profile, "display_name" | "avatar_url"> | null };

export default async function ChampionPage() {
  const { supabase, user } = await requireUser("/champion");
  const now = Date.now();
  const [settings, { data: cs }, { data: picks }] = await Promise.all([
    getSettings(supabase),
    supabase.from("contestants").select("*").order("number").returns<Contestant[]>(),
    // RLS: only my own pick until the deadline, everyone's after.
    supabase.from("champion_picks").select("user_id, contestant_id, profiles(display_name, avatar_url)").returns<PickRow[]>(),
  ]);
  const contestants = cs ?? [];
  const mine = (picks ?? []).find((p) => p.user_id === user.id)?.contestant_id ?? null;
  const myPick = contestants.find((c) => c.id === mine);
  const locked = new Date(settings.champion_locks_at).getTime() <= now;
  const winner = contestants.find((c) => c.id === settings.winner_contestant_id);

  return (
    <main className="theme-champion stack" style={{ gap: 16 }}>
      <div className="page-head">
        <p className="kicker">The Selection Ceremony</p>
        <h1><span className="metal">Who wins it all?</span></h1>
        <p className="lede">Pick the contestant who wins the season. Get it right: <strong>+1,000 Beast Bucks</strong>.</p>
      </div>

      {winner && (
        <div className="card card-gold center stack" style={{ justifyItems: "center" }}>
          <p className="kicker" style={{ margin: 0 }}>Season champion</p>
          <div className="big-num metal">#{winner.number} {winner.name}</div>
          {mine === winner.id ? (
            <>
              <p className="banner">You called it. +1,000 BB. Bow before the oracle.</p>
              <Confetti id={`champ-${winner.id}`} />
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>{mine ? "Your pick fell short. History is written by the winners." : "You didn't pick. A bold strategy."}</p>
          )}
        </div>
      )}

      {myPick?.eliminated && !winner && <div className="banner bad">🕯️ {myPick.name} has been eliminated. {MESSAGES.championEliminated}</div>}

      {!locked ? (
        <div className="card stack center">
          <p className="kicker" style={{ margin: 0 }}>Picks lock {formatDateTime(settings.champion_locks_at)}</p>
          <Countdown target={settings.champion_locks_at} serverNow={now} size="md" done="LOCKED" />
          <p className="small muted" style={{ margin: 0 }}>
            {myPick ? <>Your pick: <strong>#{myPick.number} {myPick.name}</strong>. You can switch until the deadline.</> : "You haven't picked yet."}
          </p>
        </div>
      ) : (
        !winner && <div className="card center"><strong>🔒 Picks are locked.</strong> <span className="muted">Everyone&apos;s champions are revealed below.</span></div>
      )}

      {contestants.length === 0 ? (
        <div className="card coming-soon stack">
          <span className="big-emoji" aria-hidden="true">🕵️</span>
          <h2>The contestants are being processed</h2>
          <p className="muted" style={{ margin: 0 }}>
            Our scouts are still counting them. Check back soon to choose your champion and secure your place in history.
          </p>
        </div>
      ) : !locked ? (
        <Picker contestants={contestants} mine={mine} />
      ) : (
        <div className="contestants">
          {contestants.map((c) => {
            const fans = (picks ?? []).filter((p) => p.contestant_id === c.id);
            return (
              <div key={c.id} className={`contestant ${mine === c.id ? "mine" : ""} ${c.eliminated ? "out" : ""} ${winner?.id === c.id ? "winner selected" : ""}`}>
                <ContestantFace c={c} />
                <span>{c.name}</span>
                {fans.length > 0 && (
                  <span className="row" style={{ justifyContent: "center", gap: 4 }} title={fans.map((f) => f.profiles?.display_name).join(", ")}>
                    {fans.slice(0, 5).map((f) => (
                      <Avatar key={f.user_id} name={f.profiles?.display_name || "?"} url={f.profiles?.avatar_url} size={24} />
                    ))}
                    {fans.length > 5 && <span className="small muted">+{fans.length - 5}</span>}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}

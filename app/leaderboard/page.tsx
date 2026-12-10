import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getSettings, getStandings } from "@/lib/data";
import { ordinal, type Ranked } from "@/lib/season";
import type { Contestant } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { BBHelp } from "@/components/BB";
import { Confetti } from "@/components/Confetti";

export const metadata = { title: "Leaderboard" };
export const dynamic = "force-dynamic";

function Delta({ r }: { r: Ranked }) {
  if (r.change === null) return <span className="delta muted">new</span>;
  if (r.change === 0) return <span className="delta muted">–</span>;
  return <span className={`delta ${r.change > 0 ? "up" : "down"}`}>{Math.abs(r.change)}</span>;
}

export default async function LeaderboardPage() {
  const { supabase, user } = await requireUser("/leaderboard");
  const [rows, settings, { data: cs }] = await Promise.all([
    getStandings(supabase),
    getSettings(supabase),
    supabase.from("contestants").select("id, number, name, eliminated").returns<Pick<Contestant, "id" | "number" | "name" | "eliminated">[]>(),
  ]);
  const contestant = new Map((cs ?? []).map((c) => [c.id, c]));
  const me = rows.find((r) => r.user_id === user.id);
  const podium = [rows[1], rows[0], rows[2]];

  return (
    <main className="theme-ranks stack" style={{ gap: 16 }}>
      {me?.crown && <Confetti id={`lb-lead-${me.balance}`} />}
      {settings.winner_declared_at && <Confetti id={`lb-final-${settings.winner_declared_at}`} />}
      <div className="page-head">
        <p className="kicker">Official standings</p>
        <h1><span className="metal">Leaderboard</span></h1>
        <div className="lede" style={{ margin: "0 auto" }}>Highest Beast Bucks balance wins the season. Ties share the glory. <BBHelp /></div>
      </div>

      {rows.length > 0 && (
        <div className="podium" aria-label="Top three">
          {podium.map((r, i) =>
            r ? (
              <div key={r.user_id} className={`podium-spot p${r.rank <= 3 ? r.rank : [2, 1, 3][i]}`}>
                {r.crown && <span className="crown" aria-label="First place">👑</span>}
                <Avatar name={r.display_name} url={r.avatar_url} size={i === 1 ? 72 : 56} />
                <span className="name">{r.display_name}</span>
                <span className="small muted">{r.balance.toLocaleString("en-US")} BB</span>
                <div className="podium-block">{r.rank}</div>
              </div>
            ) : (
              <div key={i} />
            ),
          )}
        </div>
      )}

      <div className="ranks">
        {rows.map((r, i) => {
          const pick = r.champion_id ? contestant.get(r.champion_id) : null;
          return (
            <div key={r.user_id} className={`card rank-row ${r.user_id === user.id ? "me" : ""}`} style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}>
              <div className="pos">{r.crown ? "👑" : r.clown ? "🤡" : r.rank}</div>
              <Avatar name={r.display_name} url={r.avatar_url} size={44} />
              <div className="who">
                <strong>{r.display_name}{r.user_id === user.id ? " (you)" : ""}</strong>
                <div className="title-tag">{r.title}</div>
                <div className="small muted">
                  {r.accuracy === null ? "No bets settled" : `${Math.round(r.accuracy * 100)}% accurate (${r.correct}/${r.settled})`}
                  {pick && <> · 👑 #{pick.number} {pick.name}{pick.eliminated ? " (out)" : ""}</>}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <strong>{r.balance.toLocaleString("en-US")}</strong>
                <div><Delta r={r} /></div>
              </div>
            </div>
          );
        })}
      </div>
      {me && (
        <p className="center muted small">
          You are {ordinal(me.rank)} of {rows.length}. Arrows show places gained or lost this week.{" "}
          <Link href="/bets">Improve your situation</Link>
        </p>
      )}
    </main>
  );
}

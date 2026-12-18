import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getProfiles, getRounds, getSettings, touchOpenRounds } from "@/lib/data";
import { computeAwards, ticketLabel, type Profile } from "@/lib/economy";
import { ordinal } from "@/lib/season";
import { Avatar } from "@/components/Avatar";
import { BBHelp } from "@/components/BB";
import { Confetti } from "@/components/Confetti";
import { CreditReport } from "@/components/CreditReport";
import { RankMove } from "./RankMove";
import { SendForm } from "./SendForm";

export const metadata = { title: "Leaderboard" };
export const dynamic = "force-dynamic";

function Change({ p }: { p: Profile }) {
  if (p.change === null) return <span className="small muted">—</span>;
  if (p.change === 0) return <span className="small muted">±0</span>;
  return <span className={`small ${p.change > 0 ? "up" : "down"}`}>{p.change > 0 ? "▲" : "▼"} {Math.abs(p.change).toLocaleString("en-US")}</span>;
}

export default async function LeaderboardPage() {
  const { supabase, user } = await requireUser("/leaderboard");
  await touchOpenRounds(supabase, await getRounds(supabase));
  const [rows, settings, { data: key }] = await Promise.all([
    getProfiles(supabase),
    getSettings(supabase),
    supabase.from("transfers").select("amount, round_key").eq("from_user", user.id),
  ]);
  // BeastPay allowance left this round (the database has the final say).
  const { data: roundKey } = await supabase.from("betting_rounds").select("id, opens_at").lte("opens_at", new Date().toISOString())
    .order("opens_at", { ascending: false }).limit(1).maybeSingle<{ id: string }>();
  const currentKey = roundKey?.id ?? "preseason";
  const sent = (key ?? []).filter((t) => t.round_key === currentKey).reduce((n, t) => n + t.amount, 0);
  const left = Math.max(0, (settings.transfer_limit ?? 2) - sent);
  const me = rows.find((r) => r.id === user.id);
  const podium = [rows[1], rows[0], rows[2]];
  const ended = !!settings.winner_declared_at;
  const awards = ended ? computeAwards(rows) : [];

  return (
    <main className="theme-ranks stack" style={{ gap: 16 }}>
      {me?.crown && <Confetti id={`lb-lead-${me.balance}`} />}
      {ended && <Confetti id={`lb-final-${settings.winner_declared_at}`} />}
      <div className="page-head">
        <p className="kicker">Official standings</p>
        <h1><span className="metal">Leaderboard</span></h1>
        <div className="lede" style={{ margin: "0 auto" }}>Highest Beast Bucks balance wins the season. Ties share the glory. <BBHelp /></div>
      </div>

      {rows.length > 0 && (
        <div className="podium" aria-label="Top three">
          {podium.map((r, i) =>
            r ? (
              <div key={r.id} className={`podium-spot p${r.rank <= 3 ? r.rank : [2, 1, 3][i]}`}>
                {r.crown && <span className="crown" aria-label="First place">👑</span>}
                <Avatar name={r.name} url={r.avatar_url} size={i === 1 ? 72 : 56} />
                <span className="name">{r.name}</span>
                <span className="small muted">{r.balance.toLocaleString("en-US")} BB</span>
                <div className="podium-block">{r.rank}</div>
              </div>
            ) : <div key={i} />,
          )}
        </div>
      )}

      {ended && (
        <section className="stack">
          <h2 className="center">🏅 Season awards</h2>
          <div className="awards">
            {awards.map((a) => (
              <div key={a.key} className="card card-gold stack" style={{ gap: 4 }}>
                <strong>{a.title}</strong>
                <span className="small muted">{a.blurb}</span>
                <span>{a.winners.length ? a.winners.join(" & ") : <span className="muted">Nobody qualified</span>}</span>
                {a.winners.length > 0 && a.value && <span className="small">{a.value}</span>}
              </div>
            ))}
          </div>
          <p className="center small muted">Honorary titles. Worth exactly as much as Beast Bucks.</p>
        </section>
      )}

      <div className="board">
        {rows.map((r) => {
          const t = ticketLabel(r.ticket);
          return (
            <details key={r.id} id={`p-${r.id}`} className={r.id === user.id ? "me" : ""}>
              <summary>
                <span className="rk">{r.id === user.id ? <RankMove rank={r.rank} crown={!!r.crown} userId={user.id} /> : r.crown ? "👑" : r.rank}</span>
                <Avatar name={r.name} url={r.avatar_url} size={40} />
                <span className="who">
                  <strong>{r.name}{r.id === user.id ? " (you)" : ""}</strong>
                  <span className="chips">
                    <span className={`rating r-${r.rating.code}`} title={r.rating.title}>{r.rating.code}</span>
                    <span className={`badge ${t.tone === "muted" ? "" : t.tone}`} style={{ fontSize: ".68rem" }}>💰 {t.text}</span>
                    {r.bailouts > 0 && <span className="badge" style={{ fontSize: ".68rem" }}>🏦 ×{r.bailouts}</span>}
                    {r.nights > 0 && <span className="badge" style={{ fontSize: ".68rem" }} title="Watch nights attended">🍿 ×{r.nights}</span>}
                    {r.snackRuns > 0 && <span className="badge" style={{ fontSize: ".68rem" }} title="Times brought snacks">🥨 ×{r.snackRuns}</span>}
                  </span>
                </span>
                <span className="bal">{r.balance.toLocaleString("en-US")}<br /><Change p={r} /></span>
              </summary>
              <CreditReport p={r} />
              {r.id !== user.id && (
                <div style={{ padding: "0 14px 14px" }}>
                  <SendForm to={r.id} name={r.name} left={Math.min(left, 2)} />
                </div>
              )}
            </details>
          );
        })}
      </div>
      {me && (
        <p className="center muted small">
          You are {ordinal(me.rank)} of {rows.length}. Tap anyone for their BeastCredit report or to send BB.{" "}
          <Link href="/bets">Improve your situation</Link>
        </p>
      )}
      <p className="center small muted">Building generational wealth that cannot be inherited, withdrawn or spent.</p>
    </main>
  );
}

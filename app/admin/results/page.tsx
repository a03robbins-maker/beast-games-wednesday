import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { contestantLabel } from "@/components/ContestantFace";
import type { Contestant, Question, Round, StagedResult } from "@/lib/types";
import { roundAccepting } from "@/lib/data";
import { SubmitButton } from "@/components/Buttons";
import { approveResults, reinstateContestant, setExitReason, setNoEliminations, setWinner, stageResults, voidBet, voidGoingHome } from "../economy-actions";
import { EliminationPicker } from "./EliminationPicker";
import { TrackerPanel } from "./TrackerPanel";

type Preview = {
  eliminated: { id: string; number: number | null; name: string; eliminated_episode: number }[];
  rounds: { id: string; name: string }[];
  bets: { id: string; wager: number; player: string; contestant: string; round: string; outcome: "won" | "lost" | "void" }[];
  tickets: { player: string; contestant: string; jackpot: number }[];
  going_home?: { id: string; round: string; player: string; contestant: string; wager: number; outcome: "won" | "lost" | "void"; payout: number }[];
  winner: { id: string; name: string } | null;
};

export default async function AdminResults({ searchParams }: { searchParams: Promise<{ reveal?: string; through?: string; tracker?: string }> }) {
  const { reveal, through: t, tracker } = await searchParams;
  const { supabase } = await requireAdmin();
  const settings = await getSettings(supabase);
  const published = settings.published_through ?? 0;
  const watched = Math.max(settings.watched_through ?? 0, published);

  if (reveal !== "1") {
    return (
      <div className="stack" style={{ gap: 20 }}>
        <h1>Results</h1>
        <section className="card card-gold stack center">
          <p style={{ margin: 0 }}>Watched through <strong>Episode {watched || "—"}</strong> · published through <strong>Episode {published || "—"}</strong>. Members only ever see published results.</p>
          <p className="muted small" style={{ margin: 0 }}>The next screen shows staged eliminations. If you haven&apos;t watched yet, look away.</p>
          <Link href="/admin/results?reveal=1" className="btn btn-gold">⚠️ Reveal results — contains spoilers</Link>
        </section>
      </div>
    );
  }

  const [{ data: cs }, { data: staged }, { data: openQs }, { data: rs }, { data: flags }] = await Promise.all([
    supabase.from("contestants").select("*").order("number", { nullsFirst: false }).order("name").returns<Contestant[]>(),
    supabase.from("contestant_results").select("*").returns<StagedResult[]>(),
    supabase.from("questions").select("*").eq("status", "open").order("created_at").returns<Question[]>(),
    supabase.from("betting_rounds").select("*").returns<Round[]>(),
    supabase.from("episode_flags").select("episode, no_eliminations").returns<{ episode: number; no_eliminations: boolean }[]>(),
  ]);
  if (watched <= published) {
    return (
      <div className="stack" style={{ gap: 20 }}>
        <h1>Results</h1>
        <section className="card stack center">
          <p style={{ margin: 0 }}>You&apos;ve watched through <strong>Episode {watched || "—"}</strong> and it&apos;s all published. Nothing to enter.</p>
          <p className="muted small" style={{ margin: 0 }}>After your next watch night, change &ldquo;We&apos;ve watched through&rdquo; at the top of this page, then come back here.</p>
        </section>
        <TrackerPanel supabase={supabase} open={tracker === "1"} published={published} watched={watched} />
      </div>
    );
  }
  const contestants = cs ?? [];
  const stagedEps = (staged ?? []).map((s) => s.eliminated_episode ?? 0);
  // Never past the episode you've watched.
  const through = Math.min(watched, Math.max(1, Number(t) || Math.max(published + 1, ...stagedEps.filter((e) => e <= watched))));
  const { data: preview, error } = await supabase.rpc("preview_results", { p_through: through });
  const p = preview as Preview | null;
  const label = (id: string) => { const c = contestants.find((x) => x.id === id); return c ? contestantLabel(c) : "?"; };
  const totals = (p?.bets ?? []).reduce((acc, b) => ({ won: acc.won + (b.outcome === "won" ? b.wager : 0), lost: acc.lost + (b.outcome === "lost" ? b.wager : 0) }), { won: 0, lost: 0 });
  const winnerStaged = (staged ?? []).find((s) => s.is_winner);
  // Props ready to settle: in a round settling now, in a round whose betting
  // has closed, or stand-alone and past their deadline.
  const settlingIds = new Set((p?.rounds ?? []).map((r) => r.id));
  const nowMs = Date.now();
  const props = (openQs ?? []).filter((q) => {
    if (!q.round_id) return new Date(q.locks_at).getTime() <= nowMs;
    const r = (rs ?? []).find((x) => x.id === q.round_id);
    if (r?.practice) return false; // settled on the Rounds page
    return !!r && (settlingIds.has(r.id) || (!roundAccepting(r, nowMs) && !!r.opens_at && new Date(r.opens_at).getTime() <= nowMs));
  });
  // Every unpublished episode up to the one being approved needs either
  // eliminations or an explicit "nobody went home" tick.
  const episodes = Array.from({ length: Math.max(0, through - published) }, (_, i) => published + 1 + i).map((ep) => ({
    ep,
    out: (staged ?? []).filter((s) => s.eliminated_episode === ep).length,
    none: (flags ?? []).some((f) => f.episode === ep && f.no_eliminations),
  }));
  const missing = episodes.filter((e) => !e.out && !e.none).map((e) => e.ep);
  const twists = episodes.filter((e) => e.none).map((e) => e.ep);
  const approveConfirm = [
    ...twists.map((ep) => `Nobody went home in Ep ${ep} — settle survival bets as WON?`),
    `Publish results through Episode ${through}? Members will see them immediately.`,
  ].join("\n\n");
  const roundName = (id: string | null | undefined) => (rs ?? []).find((r) => r.id === id)?.name;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Results <span className="badge bad">Spoilers</span></h1>
      <TrackerPanel supabase={supabase} open={tracker === "1"} published={published} watched={watched} />

      <section className="card stack">
        <h2>1 · Enter eliminations (private)</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Tick everyone who went out, then save. Nothing here is visible to members until you approve.
        </p>
        <EliminationPicker
          contestants={contestants.filter((c) => c.status === "active" && !(staged ?? []).some((s) => s.contestant_id === c.id && s.eliminated_episode))}
          defaultEpisode={Math.min(watched, Math.max(published + 1, ...stagedEps))} minEpisode={published + 1} maxEpisode={watched} />
        <details>
          <summary className="small muted">Type it instead (finishing positions, fixing mistakes)</summary>
          <form action={stageResults} className="stack" style={{ marginTop: 8 }}>
            <p className="small muted" style={{ margin: 0 }}>
              One per line: <code>number or name, episode[, finishing position]</code>. Use <code>safe</code> as the episode to clear a mistake.
            </p>
            <textarea name="results" className="mono" rows={5} placeholder={"17, 3\nMarcus Bell, 3, 412"} />
            <label>Source<input name="source" placeholder="e.g. Episode 3 broadcast / openthreadnews.com" /></label>
            <div><SubmitButton pending="Saving…">Save staged results</SubmitButton></div>
          </form>
        </details>
        {(staged ?? []).some((s) => s.eliminated_episode) && (
          <>
          <p className="small muted" style={{ margin: 0 }}>How: Quit counts as going home. Medical refunds Going Home bets on that person.</p>
          <table className="admin-table">
            <thead><tr><th>Contestant</th><th>Ep.</th><th>How</th><th>Status</th></tr></thead>
            <tbody>
              {(staged ?? []).filter((s) => s.eliminated_episode).sort((a, b) => a.eliminated_episode! - b.eliminated_episode!).map((s) => {
                const c = contestants.find((x) => x.id === s.contestant_id);
                return (
                  <tr key={s.contestant_id}>
                    <td>{label(s.contestant_id)}</td>
                    <td>{s.eliminated_episode}</td>
                    <td>
                      {c?.status === "eliminated" ? (s.exit_reason ?? "eliminated") : (
                        <form action={setExitReason} className="stack" style={{ gap: 4, minWidth: "6.5em" }}>
                          <input type="hidden" name="contestant_id" value={s.contestant_id} />
                          <select name="exit_reason" defaultValue={s.exit_reason ?? "eliminated"} aria-label="How they left" style={{ width: "100%" }}>
                            <option value="eliminated">Eliminated</option>
                            <option value="quit">Quit</option>
                            <option value="medical">Medical</option>
                          </select>
                          <SubmitButton className="link">Save</SubmitButton>
                        </form>
                      )}
                    </td>
                    <td>{c?.status === "eliminated" ? "Published" : <span className="badge">Staged</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </>
        )}
      </section>

      <section className="card stack">
        <h2>2 · Preview through episode</h2>
        <form className="row" method="get">
          <input type="hidden" name="reveal" value="1" />
          <label style={{ width: 160 }}>Last episode watched<input type="number" name="through" min={published + 1} max={watched} defaultValue={through} /></label>
          <button type="submit" className="secondary">Update preview</button>
        </form>
        {episodes.length > 0 && (
          <div className="stack" style={{ gap: 6 }}>
            {episodes.map((e) => (
              <div key={e.ep} className="row between ep-check">
                <span><strong>Episode {e.ep}</strong>{" "}
                  {e.out ? <span className="badge">{e.out} out</span> : e.none ? <span className="badge good">😱 Nobody went home</span> : <span className="badge bad">Not entered</span>}
                </span>
                {!e.out && (
                  <form action={setNoEliminations}>
                    <input type="hidden" name="episode" value={e.ep} />
                    <input type="hidden" name="through" value={through} />
                    <input type="hidden" name="on" value={e.none ? "false" : "true"} />
                    <SubmitButton className={e.none ? "link" : "secondary"} pending="Saving…">
                      {e.none ? "Undo" : "☐ No eliminations this episode"}
                    </SubmitButton>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
        {error && <p className="error">{error.message}</p>}
        {p && (
          <div className="stack small">
            <div><strong>Newly eliminated ({p.eliminated.length}):</strong> {p.eliminated.map((e) => `${e.name} (ep ${e.eliminated_episode})`).join(", ") || "none"}</div>
            <div><strong>Rounds settling:</strong> {p.rounds.map((r) => r.name).join(", ") || "none (no open round ends by this episode)"}</div>
            <div><strong>Bets resolving ({p.bets.length}):</strong> pays out {totals.won.toLocaleString("en-US")} BB, collects {totals.lost.toLocaleString("en-US")} BB</div>
            {p.bets.length > 0 && (
              <table className="admin-table">
                <thead><tr><th>Player</th><th>Bet</th><th>Result</th><th /></tr></thead>
                <tbody>
                  {p.bets.map((b) => (
                    <tr key={b.id}>
                      <td>{b.player}</td>
                      <td>{b.wager} on {b.contestant}</td>
                      <td className={b.outcome === "won" ? "up" : b.outcome === "lost" ? "down" : "muted"}>{b.outcome === "won" ? `+${b.wager}` : b.outcome === "lost" ? `−${b.wager}` : "refund"}</td>
                      <td>
                        <form action={voidBet}><input type="hidden" name="id" value={b.id} /><SubmitButton className="link" confirm="Refund this bet?">Void</SubmitButton></form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {(p.going_home ?? []).length > 0 && (() => {
              const gh = p.going_home!;
              const pot = gh.reduce((n, b) => n + b.wager, 0);
              return (
                <>
                  <div><strong>Going Home 💀 ({gh.length}):</strong> pool {pot.toLocaleString("en-US")} BB · {gh.filter((b) => b.outcome === "won").length} winning, {gh.filter((b) => b.outcome === "lost").length} losing, {gh.filter((b) => b.outcome === "void").length} refunded</div>
                  <table className="admin-table">
                    <thead><tr><th>Player</th><th>Going Home bet</th><th>Result</th><th /></tr></thead>
                    <tbody>
                      {gh.map((b) => (
                        <tr key={b.id}>
                          <td>{b.player}</td>
                          <td>{b.wager} on {b.contestant}</td>
                          <td className={b.outcome === "won" ? "up" : b.outcome === "lost" ? "down" : "muted"}>{b.outcome === "won" ? `+${b.payout}` : b.outcome === "lost" ? `−${b.wager}` : "refund"}</td>
                          <td><form action={voidGoingHome}><input type="hidden" name="id" value={b.id} /><SubmitButton className="link" confirm="Refund this bet?">Void</SubmitButton></form></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              );
            })()}
            <div><strong>Jackpot tickets collapsing:</strong> {p.tickets.map((x) => `${x.player} (${x.contestant}, ${x.jackpot.toLocaleString("en-US")})`).join(", ") || "none"}</div>
          </div>
        )}
      </section>

      <section className="card stack">
        <h2>Season winner (finale only)</h2>
        <form action={setWinner} className="row">
          <select name="contestant_id" defaultValue={winnerStaged?.contestant_id ?? ""} style={{ flex: 1 }}>
            <option value="">— not decided —</option>
            {contestants.filter((c) => c.status !== "eliminated").map((c) => <option key={c.id} value={c.id}>{contestantLabel(c)}</option>)}
          </select>
          <SubmitButton className="secondary">Stage winner</SubmitButton>
        </form>
        {settings.winner_contestant_id && <p className="small" style={{ margin: 0 }}>👑 Champion crowned and jackpots paid.</p>}
      </section>

      <form action={approveResults} className="card card-gold stack">
        <input type="hidden" name="through" value={through} />
        <h2>3 · Approve &amp; publish</h2>
        <p className="small" style={{ margin: 0 }}>
          Publishes eliminations through Episode {through}, settles {p?.bets.length ?? 0} survival bets{props.length ? " and the prop bets you answer" : ""}, updates jackpot tickets, the leaderboard and
          BeastCredit, and drafts the Beast Street Journal. Safe to repeat: nothing pays twice.
        </p>
        {props.length > 0 && (
          <div className="stack">
            <strong>Prop bets</strong>
            <span className="small muted">Pick each answer. Leave one blank to settle it later.</span>
            {props.map((q) => (
              <label key={q.id}>
                {q.prompt}{q.round_id ? <span className="small muted"> · {roundName(q.round_id)}</span> : null}
                <select name={`prop:${q.id}`} defaultValue="">
                  <option value="">— settle later —</option>
                  {q.options.map((o, i) => <option key={i} value={i}>{o}</option>)}
                  <option value="void">Void (refund everyone)</option>
                </select>
              </label>
            ))}
          </div>
        )}
        {p?.winner && !settings.winner_contestant_id && (
          <label className="row" style={{ gap: 8 }}><input type="checkbox" name="crown" style={{ width: "auto" }} /> Also crown {p.winner.name} and pay Mega Jackpots</label>
        )}
        {missing.length > 0 ? (
          <p className="error" style={{ margin: 0 }}>
            Episode {missing.join(", ")}: enter who went out, or tick &ldquo;No eliminations this episode&rdquo; above.
          </p>
        ) : (
          <SubmitButton className="btn-gold btn-huge" pending="Publishing…" confirm={approveConfirm}>
            APPROVE &amp; PUBLISH RESULTS
          </SubmitButton>
        )}
      </form>

      {contestants.some((c) => c.status === "eliminated") && (
        <details className="card">
          <summary>Returning contestant? Reinstate</summary>
          <div className="stack small" style={{ marginTop: 8 }}>
            {contestants.filter((c) => c.status === "eliminated").map((c) => (
              <form key={c.id} action={reinstateContestant} className="row between">
                <input type="hidden" name="id" value={c.id} />
                <span>{contestantLabel(c)} (ep {c.eliminated_episode ?? "?"})</span>
                <SubmitButton className="link" confirm={`Reinstate ${c.name}? Already-settled bets are not changed.`}>Reinstate</SubmitButton>
              </form>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

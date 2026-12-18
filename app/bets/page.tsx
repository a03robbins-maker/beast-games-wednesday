import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { currentRound, getEvents, getMyRound, getRounds, getSettings, getWallet, roundAccepting } from "@/lib/data";
import { bailoutMessage, formatEpisodes, wagerSteps } from "@/lib/economy";
import { formatDateTime, formatShortDate } from "@/lib/format";
import { MESSAGES } from "@/lib/season";
import type { Contestant, GoingHomeBet, LedgerRow, Prediction, Question, Round, SurvivalBet } from "@/lib/types";
import { BBHelp } from "@/components/BB";
import { SubmitButton } from "@/components/Buttons";
import { contestantLabel, contestantLine, isOut } from "@/components/ContestantFace";
import { Countdown } from "@/components/Countdown";
import { BetForm } from "./BetForm";
import { SurvivalForm } from "./SurvivalForm";
import { ResultsReveal, type RevealCard } from "./ResultsReveal";
import { CountUp } from "@/components/CountUp";
import { cancelGoingHome, cancelSurvival, withdrawBet } from "./actions";

export const metadata = { title: "Place your bets" };
export const dynamic = "force-dynamic";

const KIND_LABEL: Record<LedgerRow["kind"], string> = {
  start: "Starting fortune",
  prediction: "Prop bet settled",
  survival: "Survival bet settled",
  champion: "Champion bonus",
  bailout: "Federal Reserve bailout",
  adjustment: "Control Room adjustment",
  jackpot: "MEGA JACKPOT",
  transfer: "BeastPay",
  attendance: "Attendance bonus",
  snacks: "Snack bonus",
  going_home: "Going Home 💀 settled",
};

export default async function BetsPage() {
  const { supabase, user } = await requireUser("/bets");
  const now = Date.now();
  await supabase.rpc("sweep_round_locks");   // reveal picks + hedge alerts for rounds that just locked
  const rounds = await getRounds(supabase);
  const round = currentRound(rounds, now);
  // my_round also takes the round's opening snapshot (bailout + allowance).
  const mr = round ? await getMyRound(supabase, round.id) : null;
  const [wallet, settings, events, { data: qs }, { data: preds }, { data: sbets }, { data: cs }, { data: ledger }] = await Promise.all([
    getWallet(supabase),
    getSettings(supabase),
    getEvents(supabase),
    supabase.from("questions").select("*").order("locks_at").order("created_at").returns<Question[]>(),
    supabase.from("predictions").select("*").returns<Prediction[]>(),
    supabase.from("survival_bets").select("*").returns<SurvivalBet[]>(),
    supabase.from("contestants").select("*").order("number", { nullsFirst: false }).order("name").returns<Contestant[]>(),
    supabase.from("ledger").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(40).returns<LedgerRow[]>(),
  ]);
  const [{ data: ghs }, { data: pot }] = await Promise.all([
    supabase.from("going_home_bets").select("*").returns<GoingHomeBet[]>(),
    round ? supabase.rpc("going_home_pot", { p_round: round.id }) : Promise.resolve({ data: 0 }),
  ]);
  const goingHome = ghs ?? [];
  const potNow = Number(pot ?? 0);
  const myHome = round ? goingHome.filter((b) => b.round_id === round.id && b.user_id === user.id && b.outcome !== "void") : [];
  const contestants = cs ?? [];
  const cName = (id: string) => { const c = contestants.find((x) => x.id === id); return c ? contestantLine(c) : "Unknown"; };
  const questions = qs ?? [];
  const allPreds = preds ?? [];
  const mine = new Map(allPreds.filter((p) => p.user_id === user.id).map((p) => [p.question_id, p]));
  const survival = sbets ?? [];
  const onBreak = !!settings.break_starts_at && !!settings.break_ends_at
    && now >= new Date(settings.break_starts_at).getTime() && now < new Date(settings.break_ends_at).getTime();
  const accepting = round ? roundAccepting(round, now) && !onBreak : false;
  const room = mr ? Math.max(0, Math.min(mr.allowance - mr.spent, mr.available)) : 0;
  const myRoundBets = round ? survival.filter((b) => b.round_id === round.id && b.user_id === user.id && b.outcome !== "void") : [];
  const roundProps = round ? questions.filter((q) => q.round_id === round.id && q.status === "open") : [];
  // Everything you have riding on this round, and what it pays if it all hits.
  const myRoundProps = round ? questions.filter((q) => q.round_id === round.id && q.status === "open" && mine.get(q.id)) : [];
  const potentialWin = myRoundBets.filter((b) => !b.outcome).reduce((n, b) => n + b.wager, 0)
    + myRoundProps.reduce((n, q) => n + (mine.get(q.id)?.wager ?? 0), 0);
  const legacyOpen = questions.filter((q) => !q.round_id && q.status === "open" && new Date(q.locks_at).getTime() > now);
  const legacySteps = wagerSteps(settings.wager_min ?? 50, settings.wager_max ?? 500, settings.wager_step ?? 50, wallet.available);
  const eventTitle = (id: string | null) => events.find((e) => e.id === id)?.title;
  const promptById = new Map(questions.map((q) => [q.id, q.prompt]));
  const past = rounds.filter((r) => r.status !== "open" || (r.id !== round?.id && survival.some((b) => b.round_id === r.id && b.user_id === user.id)));
  // How everyone would have done in finished practice rounds.
  const practiceBoards = new Map(await Promise.all(
    past.slice(0, 8).filter((r) => r.practice && r.status === "settled").map(async (r) => {
      const { data } = await supabase.rpc("practice_standings", { p_round: r.id });
      return [r.id, (data ?? []) as { user_id: string; name: string; net: number; bets: number }[]] as const;
    }),
  ));

  const status = (r: Round) => {
    if (r.status === "settled") return { label: "Settled", tone: "gold" };
    if (r.status === "void") return { label: "Voided · refunded", tone: "" };
    if (roundAccepting(r, now)) return { label: "Open", tone: "good" };
    if (r.paused) return { label: "Paused", tone: "bad" };
    if (!r.opens_at || new Date(r.opens_at).getTime() > now) return { label: "Opening soon", tone: "" };
    return { label: "Closed · awaiting results", tone: "" };
  };

  // The most recently settled real round I bet on: replayed once per device as a card reveal.
  const lastSettled = rounds.filter((r) => r.status === "settled" && !r.practice && r.settled_at)
    .sort((a, b) => (b.settled_at ?? "").localeCompare(a.settled_at ?? ""))[0];
  const cShort = (id: string) => { const c = contestants.find((x) => x.id === id); return c ? contestantLabel(c) : "Unknown"; };
  const revealCards: RevealCard[] = !lastSettled ? [] : [
    ...goingHome.filter((b) => b.round_id === lastSettled.id && b.user_id === user.id && b.outcome)
      .map((b) => ({ label: cShort(b.contestant_id), detail: `goes home 💀 · ${b.wager} BB`, amount: b.outcome === "void" ? 0 : b.payout ?? 0, outcome: b.outcome as RevealCard["outcome"] })),
    ...survival.filter((b) => b.round_id === lastSettled.id && b.user_id === user.id && b.outcome)
      .map((b) => ({ label: cShort(b.contestant_id), detail: `survives · ${b.wager} BB`, amount: b.outcome === "won" ? b.wager : b.outcome === "lost" ? -b.wager : 0, outcome: b.outcome as RevealCard["outcome"] })),
    ...questions.filter((q) => q.round_id === lastSettled.id).flatMap((q) => {
      const p = mine.get(q.id);
      return p?.outcome ? [{ label: q.prompt, detail: `${q.options[p.option_index]} · ${p.wager} BB`, amount: p.outcome === "won" ? p.wager : p.outcome === "lost" ? -p.wager : 0, outcome: p.outcome as RevealCard["outcome"] }] : [];
    }),
  ].slice(0, 12);

  return (
    <main className="theme-bets stack" style={{ gap: 16 }}>
      {lastSettled && revealCards.length > 0 && <ResultsReveal roundId={lastSettled.id} roundName={lastSettled.name} cards={revealCards} />}
      <div className="page-head">
        <p className="kicker">The Beast Bucks Exchange</p>
        <h1>Place your bets</h1>
        <p className="lede">Pick up to three contestants to survive. Even money: right doubles your stake, wrong loses it.</p>
      </div>

      {mr && mr.bailout > 0 && (
        <div className="notice gold">🏦 <strong>{bailoutMessage(mr.bailout)}</strong> +{mr.bailout} BB from the Federal Reserve.</div>
      )}

      {!round ? (
        <div className="card center stack">
          <strong>{MESSAGES.marketsClosed}</strong>
          <span className="muted small">The Commissioner opens a new round before each watch party.</span>
        </div>
      ) : (
        <section className="card card-gold stack" id="round">
          <div className="row between">
            <span className={`badge ${status(round).tone}`}>{status(round).label}</span>
            <span className="small muted">{eventTitle(round.event_id) ?? ""}</span>
          </div>
          <h2 style={{ margin: 0 }}>{round.name}</h2>
          {round.practice ? (
            <p className="banner" style={{ margin: 0 }}>
              🎓 PRACTICE ROUND: play money. Bet freely; nothing you win or lose here touches your real balance.
            </p>
          ) : <p className="muted" style={{ margin: 0 }}>{formatEpisodes(round.episodes)}</p>}
          <p className="small muted round-times" style={{ margin: 0 }}>
            🟢 Opens {round.opens_at ? formatDateTime(round.opens_at) : "when the previous round settles"}
            {" · "}🔒 Locks {round.closes_at ? formatDateTime(round.closes_at) : "at watch-night start"}
          </p>
          {onBreak && (
            <div className="notice gold">{settings.break_label || "🎄 Christmas break"}: no bets or bailouts this week. Betting reopens {settings.break_ends_at ? formatDateTime(settings.break_ends_at) : "soon"}.</div>
          )}
          {accepting && round.closes_at && (
            <>
              <span className="kicker" style={{ margin: 0 }}>Betting closes in</span>
              <Countdown target={round.closes_at} serverNow={now} size="sm" done="CLOSED" />
            </>
          )}
          {!accepting && round.opens_at && new Date(round.opens_at).getTime() > now && !round.paused && (
            <>
              <span className="kicker" style={{ margin: 0 }}>Opens in</span>
              <Countdown target={round.opens_at} serverNow={now} size="sm" done="OPEN" />
            </>
          )}
          {mr && (
            <div className="market-bar">
              <div className="card stat"><div className="label">Balance</div><div className="value"><CountUp value={wallet.balance} storeKey="balance" /></div></div>
              <div className="card stat"><div className="label">Round limit</div><div className="value">{mr.allowance.toLocaleString("en-US")}</div></div>
              <div className="card stat card-gold"><div className="label">Available to wager</div><div className="value up">{room.toLocaleString("en-US")} BB</div></div>
            </div>
          )}
          {potentialWin > 0 && (
            <div className="payout payout-round" aria-live="polite">
              <div className="payout-win">
                <span className="small">🤑 If all your bets this round hit</span>
                <strong className="up">+{potentialWin.toLocaleString("en-US")} BB</strong>
                <span className="small muted">
                  {round.practice ? "Would be" : "Balance"} {(wallet.balance + potentialWin).toLocaleString("en-US")} BB{round.practice ? " (play money)" : ""}
                </span>
              </div>
              <div className="payout-lose small muted">{myRoundBets.length + myRoundProps.length} bet{myRoundBets.length + myRoundProps.length === 1 ? "" : "s"} riding</div>
            </div>
          )}
          <div className="center small muted">Bets {round.wager_min}–{round.wager_max} BB in steps of {round.wager_step} · even money: win what you bet <BBHelp /></div>
        </section>
      )}

      {round && round.survival_enabled && (
        <section className="card stack" id="survival">
          <h2 style={{ margin: 0 }}>Survival bets <span className="muted small">({myRoundBets.length}/3)</span></h2>
          <p className="small muted" style={{ margin: 0 }}>
            {round.practice
              ? <>Does your contestant survive the practice round? The Commissioner decides who&apos;s &ldquo;out&rdquo; when it ends. Still standing = you win.</>
              : <>Does your contestant make it through {formatEpisodes(round.episodes).toLowerCase()}? If they&apos;re still standing after the last one, you win.</>}
          </p>
          {myRoundBets.length > 0 && (
            <div className="mybets">
              {myRoundBets.map((b) => (
                <div key={b.id} className="mybet">
                  <span><strong>{cName(b.contestant_id)}</strong> survives
                    {!accepting && myHome.some((g) => g.contestant_id === b.contestant_id) && <> <span className="badge bad">HEDGED</span></>}
                    <br /><span className="small muted">{b.wager} BB to win {b.wager} BB</span></span>
                  {accepting ? (
                    <form action={cancelSurvival}>
                      <input type="hidden" name="round_id" value={round.id} />
                      <input type="hidden" name="contestant_id" value={b.contestant_id} />
                      <SubmitButton className="link" pending="Cancelling…">Cancel</SubmitButton>
                    </form>
                  ) : <span className="badge">🔒 Locked</span>}
                </div>
              ))}
            </div>
          )}
          {accepting && myRoundBets.length < 3 && room >= round.wager_min && (
            <SurvivalForm roundId={round.id}
              contestants={contestants.filter((c) => !isOut(c) && c.status !== "winner" && !myRoundBets.some((b) => b.contestant_id === c.id))}
              steps={wagerSteps(round.wager_min, round.wager_max, round.wager_step, round.wager_max)} room={room}
              balance={wallet.balance} practice={!!round.practice} />
          )}
          {accepting && myRoundBets.length < 3 && room < round.wager_min && (
            <p className="muted small" style={{ margin: 0 }}>You&apos;ve used your betting allowance for this round. Fiscal restraint, finally.</p>
          )}
          {!accepting && myRoundBets.length === 0 && <p className="muted small" style={{ margin: 0 }}>{MESSAGES.marketsClosed}</p>}
        </section>
      )}

      {round && round.survival_enabled && (
        <section className="card stack going-home" id="going-home">
          <h2 style={{ margin: 0 }}>Going Home 💀 <span className="muted small">({myHome.length}/3)</span></h2>
          <p className="small muted" style={{ margin: 0 }}>
            Bet that a contestant gets eliminated {round.practice ? "in the practice round" : `in ${formatEpisodes(round.episodes).toLowerCase()}`}.
            All Going Home bets form one pool: winners get their stake back plus a share of the losing stakes, in proportion to what they bet.
            Nobody right? Everyone gets a refund. Quitting counts as going home; a medical exit refunds the bet.
          </p>
          <div className="row between small"><span>💰 Pool so far</span><strong>{potNow.toLocaleString("en-US")} BB</strong></div>
          {myHome.length > 0 && (
            <div className="mybets">
              {myHome.map((b) => (
                <div key={b.id} className="mybet">
                  <span><strong>{cName(b.contestant_id)}</strong> goes home 💀
                    {!accepting && myRoundBets.some((s) => s.contestant_id === b.contestant_id) && <> <span className="badge bad">HEDGED</span></>}
                    <br /><span className="small muted">{b.wager} BB · win up to +{Math.max(0, potNow - b.wager).toLocaleString("en-US")} BB if only you called it</span></span>
                  {accepting ? (
                    <form action={cancelGoingHome}>
                      <input type="hidden" name="round_id" value={round.id} />
                      <input type="hidden" name="contestant_id" value={b.contestant_id} />
                      <SubmitButton className="link" pending="Cancelling…">Cancel</SubmitButton>
                    </form>
                  ) : <span className="badge">🔒 Locked</span>}
                </div>
              ))}
            </div>
          )}
          {accepting && myHome.length < 3 && room >= round.wager_min && (
            <SurvivalForm mode="home" pot={potNow} roundId={round.id}
              contestants={contestants.filter((c) => !isOut(c) && c.status !== "winner" && !myHome.some((b) => b.contestant_id === c.id))}
              steps={wagerSteps(round.wager_min, round.wager_max, round.wager_step, round.wager_max)} room={room}
              balance={wallet.balance} practice={!!round.practice} />
          )}
          {accepting && myHome.length < 3 && room < round.wager_min && (
            <p className="muted small" style={{ margin: 0 }}>You&apos;ve used your betting allowance for this round.</p>
          )}
          {!accepting && myHome.length === 0 && <p className="muted small" style={{ margin: 0 }}>{MESSAGES.marketsClosed}</p>}
        </section>
      )}

      {roundProps.length > 0 && <h2>Prop bets</h2>}
      {roundProps.map((q) => {
        const cur = mine.get(q.id);
        return (
          <section key={q.id} id={`q-${q.id}`} className="card question">
            <span className={`badge ${accepting ? "good" : ""}`}>{accepting ? "Open" : "🔒 Locked"}</span>
            <h3>{q.prompt}</h3>
            {accepting ? (
              <>
                <BetForm questionId={q.id} options={q.options} current={cur ? { option: cur.option_index, wager: cur.wager } : null}
                  available={room + (cur?.wager ?? 0)} steps={wagerSteps(round!.wager_min, round!.wager_max, round!.wager_step, round!.wager_max)}
                  balance={wallet.balance} practice={!!round!.practice} />
                {cur && (
                  <form action={withdrawBet}>
                    <input type="hidden" name="question_id" value={q.id} />
                    <SubmitButton className="link" pending="Withdrawing…">Withdraw my bet</SubmitButton>
                  </form>
                )}
              </>
            ) : (
              <p style={{ margin: 0 }}>{cur ? <>You bet <strong>{cur.wager} BB</strong> on <strong>{q.options[cur.option_index]}</strong>.</> : <span className="muted">You sat this one out.</span>}</p>
            )}
          </section>
        );
      })}

      {legacyOpen.map((q) => {
        const cur = mine.get(q.id);
        return (
          <section key={q.id} id={`q-${q.id}`} className="card question">
            <div className="row between">
              <span className="badge good">Bonus market</span>
              <span className="small muted">Closes {formatDateTime(q.locks_at)}</span>
            </div>
            <h3>{q.prompt}</h3>
            <BetForm questionId={q.id} options={q.options} current={cur ? { option: cur.option_index, wager: cur.wager } : null}
              available={wallet.available + (cur?.wager ?? 0)} steps={legacySteps.length ? legacySteps : [settings.wager_min ?? 50]}
              balance={wallet.balance} />
            {cur && (
              <form action={withdrawBet}>
                <input type="hidden" name="question_id" value={q.id} />
                <SubmitButton className="link" pending="Withdrawing…">Withdraw my bet</SubmitButton>
              </form>
            )}
          </section>
        );
      })}

      {past.length > 0 && <h2>Past rounds</h2>}
      {past.slice(0, 8).map((r) => {
        const mineHere = survival.filter((b) => b.round_id === r.id && b.user_id === user.id);
        const homeHere = goingHome.filter((b) => b.round_id === r.id && b.user_id === user.id);
        const props = questions.filter((q) => q.round_id === r.id && q.status !== "open");
        const net = mineHere.reduce((n, b) => n + (b.outcome === "won" ? b.wager : b.outcome === "lost" ? -b.wager : 0), 0)
          + props.reduce((n, q) => { const p = mine.get(q.id); return n + (p?.outcome === "won" ? p.wager : p?.outcome === "lost" ? -p.wager : 0); }, 0)
          + homeHere.reduce((n, b) => n + (b.payout ?? 0), 0);
        return (
          <details key={r.id} className="card">
            <summary className="row between" style={{ cursor: "pointer" }}>
              <span><strong>{r.name}</strong> <span className="small muted">· {r.practice ? "Practice (play money)" : formatEpisodes(r.episodes)}</span></span>
              {r.status === "settled" ? <strong className={net > 0 ? "up" : net < 0 ? "down" : ""}>{r.practice ? "would be " : ""}{net > 0 ? "+" : net < 0 ? "−" : "±"}{Math.abs(net)}</strong>
                : <span className={`badge ${status(r).tone}`}>{status(r).label}</span>}
            </summary>
            <div className="stack" style={{ marginTop: 10 }}>
              {mineHere.length === 0 && homeHere.length === 0 && props.every((q) => !mine.get(q.id)) && <span className="muted small">You sat this round out.</span>}
              {homeHere.map((b) => (
                <div key={b.id} className="row between small">
                  <span>{cName(b.contestant_id)} goes home 💀 · {b.wager} BB</span>
                  <span className={b.outcome === "won" ? "up" : b.outcome === "lost" ? "down" : "muted"}>
                    {b.outcome === "won" ? `+${b.payout ?? 0}` : b.outcome === "lost" ? `−${b.wager}` : b.outcome === "void" ? "refunded" : "pending"}
                  </span>
                </div>
              ))}
              {mineHere.map((b) => (
                <div key={b.id} className="row between small">
                  <span>{cName(b.contestant_id)} survives · {b.wager} BB</span>
                  <span className={b.outcome === "won" ? "up" : b.outcome === "lost" ? "down" : "muted"}>
                    {b.outcome === "won" ? `+${b.wager}` : b.outcome === "lost" ? `−${b.wager}` : b.outcome === "void" ? "Refunded" : "Pending"}
                  </span>
                </div>
              ))}
              {props.map((q) => {
                const p = mine.get(q.id);
                return p ? (
                  <div key={q.id} className="row between small">
                    <span>{q.prompt} · {q.options[p.option_index]}{q.correct_option !== null ? ` (answer: ${q.options[q.correct_option]})` : ""}</span>
                    <span className={p.outcome === "won" ? "up" : p.outcome === "lost" ? "down" : "muted"}>
                      {p.outcome === "won" ? `+${p.wager}` : p.outcome === "lost" ? `−${p.wager}` : "Refunded"}
                    </span>
                  </div>
                ) : null;
              })}
              {r.practice && r.status === "settled" && (
                <div className="stack" style={{ gap: 4 }}>
                  <span className="small muted">
                    Out in the practice: {(r.practice_out ?? []).length ? (r.practice_out ?? []).map(cName).join(", ") : "nobody"}
                  </span>
                  {(practiceBoards.get(r.id) ?? []).length > 0 && <strong className="small">Practice standings (play money)</strong>}
                  {(practiceBoards.get(r.id) ?? []).map((s, i) => (
                    <div key={s.user_id} className="row between small">
                      <span>{i + 1}. {s.name}{s.user_id === user.id ? " (you)" : ""}</span>
                      <span className={s.net > 0 ? "up" : s.net < 0 ? "down" : "muted"}>{s.net > 0 ? "+" : s.net < 0 ? "−" : "±"}{Math.abs(s.net)}</span>
                    </div>
                  ))}
                </div>
              )}
              {r.status !== "open" && (() => {
                const crowd = survival.filter((b) => b.round_id === r.id);
                const counts = new Map<string, number>();
                for (const b of crowd) counts.set(b.contestant_id, (counts.get(b.contestant_id) ?? 0) + 1);
                const topPicks = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
                return topPicks.length ? (
                  <span className="small muted">Crowd favourites: {topPicks.map(([id, n]) => `${cName(id)} (${n})`).join(", ")}</span>
                ) : null;
              })()}
            </div>
          </details>
        );
      })}

      <section className="card stack">
        <h2>Transaction history</h2>
        {(ledger ?? []).map((l) => (
          <div key={l.id} className="row between">
            <span>
              {KIND_LABEL[l.kind] ?? l.kind}
              <span className="small muted">
                {" · "}{formatShortDate(l.created_at)}
                {l.kind === "prediction" && promptById.get(l.ref) ? ` · ${promptById.get(l.ref)}` : ""}
                {l.note ? ` · ${l.note}` : ""}
              </span>
            </span>
            <strong className={l.amount > 0 ? "up" : "down"}>{l.amount > 0 ? "+" : "−"}{Math.abs(l.amount).toLocaleString("en-US")}</strong>
          </div>
        ))}
      </section>
      <p className="center small muted">Beast Bucks are not FDIC insured. Frankly, nothing about this is insured. · <Link href="/rules">How betting works</Link></p>
    </main>
  );
}

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { parseContestantList, parseEpisodes, parseResults } from "@/lib/economy";
import { formatDateTime, fromLocalInput } from "@/lib/format";
import { emailConfigured, escapeHtml, sendEmail } from "@/lib/email";
import { nonBettors } from "@/lib/reminders";
import { draftEdition } from "@/lib/journal";
import { readTracker, TRACKER_NAME } from "@/lib/tracker";
import { compareTracker, countryKey } from "@/lib/tracker-parse";
import type { Contestant, Round } from "@/lib/types";

// Commissioner actions for the Beast Bucks economy. Every action re-checks
// admin status; RLS, column grants and the database functions back this up.

function text(formData: FormData, key: string) {
  const v = String(formData.get(key) ?? "").trim();
  return v || null;
}

function done(path: string, error?: { message: string } | null, toast = "saved"): never {
  revalidatePath("/", "layout");
  const sep = path.includes("?") ? "&" : "?";
  redirect(error ? `${path}${sep}err=${encodeURIComponent(error.message.slice(0, 160))}` : `${path}${sep}toast=${toast}`);
}

// ── Betting rounds ───────────────────────────────────────────
export async function saveRound(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = text(formData, "id");
  const name = text(formData, "name");
  const practice = !id && formData.get("practice") === "on";
  // Practice rounds aren't tied to real episodes ("0" just fills the column).
  const episodes = parseEpisodes(text(formData, "episodes") ?? "") ?? (practice ? [0] : null);
  if (!name) done("/admin/rounds", { message: "Give the round a name." });
  if (!episodes) done("/admin/rounds", { message: 'Episodes look like "3" or "4-6" or "4, 5, 7".' });
  const opens = text(formData, "opens_at");
  const closes = text(formData, "closes_at");
  const row = {
    name,
    episodes,
    event_id: text(formData, "event_id"),
    opens_at: opens ? fromLocalInput(opens) : null,
    closes_at: closes ? fromLocalInput(closes) : null,
    survival_enabled: formData.get("survival_enabled") === "on",
    is_finale: !practice && formData.get("is_finale") === "on",
  };
  if (row.opens_at && row.closes_at && row.closes_at <= row.opens_at) done("/admin/rounds", { message: "Betting must close after it opens." });
  const { error } = id
    ? await supabase.from("betting_rounds").update(row).eq("id", id)
    : await supabase.from("betting_rounds").insert({ ...row, practice });
  done("/admin/rounds", error, "round");
}

/** Email everyone who hasn't bet in this round yet. */
export async function sendReminder(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = String(formData.get("id"));
  if (!emailConfigured()) done("/admin/rounds", { message: "Email isn't set up yet: add RESEND_API_KEY and EMAIL_FROM in Vercel." });
  const { data: r } = await supabase.from("betting_rounds").select("*").eq("id", id).single<Round>();
  if (!r || r.status !== "open") done("/admin/rounds", { message: "That round isn't open." });
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://beastgames.robbinz.space").replace(/\/$/, "");
  const closes = r.closes_at ? `Betting closes ${formatDateTime(r.closes_at)}.` : "Betting closes when the episodes start.";
  const people = await nonBettors(supabase, id);
  let sent = 0;
  for (const p of people) {
    const name = escapeHtml(p.display_name || "investor");
    try {
      await sendEmail(p.email, `${r.practice ? "Practice round" : r.name}: you haven't placed a bet`, `
        <h2>The markets are waiting, ${name}.</h2>
        <p>You haven't placed a bet in <strong>${escapeHtml(r.name)}</strong> yet. ${escapeHtml(closes)}</p>
        <p><a href="${site}/bets">Place your bets</a></p>
        <p style="color:#888">Beast Bucks are not real money. Your indecision, however, is very real.</p>`);
      sent++;
    } catch (e) {
      if (sent === 0) done("/admin/rounds", { message: (e as Error).message });
      break;
    }
    await new Promise((res) => setTimeout(res, 600)); // stay under Resend's rate limit
  }
  await supabase.from("betting_rounds").update({ reminded_at: new Date().toISOString() }).eq("id", id);
  done("/admin/rounds", null, "reminded");
}

/** Finish a practice round like approving real results, with play money:
 *  answer its props, settle survival bets against the pretend eliminations
 *  ("out:<contestant id>"), refund unanswered props. Nothing reaches the ledger. */
export async function settlePractice(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = String(formData.get("id"));
  const { data: r } = await supabase.from("betting_rounds").select("*").eq("id", id).single<Round>();
  if (!r?.practice) done("/admin/rounds", { message: "That is not a practice round." });
  const nowIso = new Date().toISOString();
  if (!r.closes_at || r.closes_at > nowIso) {
    const { error } = await supabase.from("betting_rounds").update({ closes_at: nowIso }).eq("id", id);
    if (error) done("/admin/rounds", error);
  }
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("prop:") || String(v) === "") continue;
    const { error } = await supabase.rpc("resolve_question", {
      p_question: k.slice(5), p_correct: String(v) === "void" ? null : Number(v),
    });
    if (error) done("/admin/rounds", { message: `Prop bet: ${error.message}` });
  }
  const out = [...formData.keys()].filter((k) => k.startsWith("out:")).map((k) => k.slice(4));
  const { error } = await supabase.rpc("finish_practice_round", { p_round: id, p_out: out });
  done("/admin/rounds", error, "practice");
}

export async function openNow(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = String(formData.get("id"));
  const { data: r } = await supabase.from("betting_rounds").select("opens_at, closes_at").eq("id", id).single();
  const now = new Date().toISOString();
  const { error } = await supabase.from("betting_rounds").update({
    // Already open? Keep the real opening time (pressing it twice used to rewrite it).
    opens_at: r?.opens_at && r.opens_at <= now ? r.opens_at : now,
    paused: false,
    closes_at: r?.closes_at && r.closes_at > now ? r.closes_at : null,
  }).eq("id", id);
  // Take the opening snapshot (Fed top-ups + allowances) right away.
  if (!error) await supabase.rpc("my_round", { p_round: id });
  done("/admin/rounds", error, "round");
}

export async function closeNow(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("betting_rounds").update({ closes_at: new Date().toISOString() }).eq("id", String(formData.get("id")));
  done("/admin/rounds", error, "marketsClosed");
}

export async function setPaused(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("betting_rounds").update({ paused: formData.get("paused") === "true" }).eq("id", String(formData.get("id")));
  done("/admin/rounds", error, "round");
}

export async function voidRound(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("void_round", { p_round: String(formData.get("id")) });
  done("/admin/rounds", error, "voided");
}

export async function deleteRound(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("betting_rounds").delete().eq("id", String(formData.get("id")));
  done("/admin/rounds", error && { message: error.code === "23503" ? "People have bet in this round. Void and refund it instead." : error.message });
}

export async function voidBet(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("void_survival_bet", { p_bet: String(formData.get("id")) });
  done("/admin/results?reveal=1", error, "voided");
}

// ── Wager defaults + jackpot deadlines ───────────────────────
export async function saveWagerDefaults(formData: FormData) {
  const { supabase } = await requireAdmin();
  const n = (k: string) => Math.trunc(Number(formData.get(k)));
  const row = {
    allowance_pct: n("allowance_pct"), allowance_cap: n("allowance_cap"),
    wager_min: n("wager_min"), wager_max: n("wager_max"), wager_step: n("wager_step"),
    attendance_bonus: n("attendance_bonus"), snack_bonus: n("snack_bonus"),
    trailer_url: text(formData, "trailer_url"), updated_at: new Date().toISOString(),
  };
  const bonusOk = [row.attendance_bonus, row.snack_bonus].every((v) => Number.isFinite(v) && v >= 0 && v <= 10000);
  const { attendance_bonus: _a, snack_bonus: _s, ...limits } = row;
  if (!bonusOk || Object.values(limits).some((v) => typeof v === "number" && (!Number.isFinite(v) || v < 1)) || row.wager_min > row.wager_max) {
    done("/admin/season", { message: "Check the numbers: all must be positive and min ≤ max." });
  }
  const { error } = await supabase.from("season_settings").update(row).eq("id", 1);
  done("/admin/season", error);
}

export async function saveTier(formData: FormData) {
  const { supabase } = await requireAdmin();
  const closes = text(formData, "closes_at");
  const amount = Math.trunc(Number(formData.get("amount")));
  if (!closes || !(amount >= 1 && amount <= 100000)) done("/admin/season", { message: "Amount 1–100,000 and a deadline are required." });
  const { error } = await supabase.from("jackpot_tiers").update({
    title: text(formData, "title") ?? "Untitled", amount, closes_at: fromLocalInput(closes),
  }).eq("tier", Number(formData.get("tier")));
  done("/admin/season", error);
}

// ── Contestants ──────────────────────────────────────────────
export async function importContestants(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { rows, errors } = parseContestantList(text(formData, "list") ?? "");
  if (errors.length) done("/admin/contestants", { message: errors.slice(0, 2).join(" · ") });
  if (!rows.length) done("/admin/contestants", { message: "Paste at least one contestant." });
  const { data: existing } = await supabase.from("contestants").select("id, number, name").returns<Pick<Contestant, "id" | "number" | "name">[]>();
  const source = text(formData, "source") ?? "Manual import";
  for (const r of rows) {
    const match = (existing ?? []).find((c) => (r.number !== null && c.number === r.number) || c.name.toLowerCase() === r.name.toLowerCase());
    const row = { name: r.name, number: r.number, country: r.country, country_code: r.country_code, source };
    const { error } = match
      ? await supabase.from("contestants").update(row).eq("id", match.id)
      : await supabase.from("contestants").insert(row);
    if (error) done("/admin/contestants", { message: `${r.name}: ${error.message}` });
  }
  done("/admin/contestants", null, "imported");
}

export async function saveContestant(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = text(formData, "id");
  const num = text(formData, "number");
  const cc = text(formData, "country_code")?.toUpperCase() ?? null;
  const row = {
    name: text(formData, "name"),
    number: num ? Math.trunc(Number(num)) : null,
    country: text(formData, "country"),
    country_code: cc && /^[A-Z]{2}$/.test(cc) ? cc : null,
  };
  if (!row.name) done("/admin/contestants", { message: "Name is required." });
  // Player name: an admin edit marks it verified; unchanged keeps its source.
  const player = text(formData, "player_name");
  const { data: before } = id ? await supabase.from("contestants").select("player_name, name_source").eq("id", id).maybeSingle() : { data: null };
  const changed = (before?.player_name ?? null) !== player;
  const full = { ...row, player_name: player, name_source: player ? (changed ? "admin" : before?.name_source ?? "admin") : null };
  const { error } = id ? await supabase.from("contestants").update(full).eq("id", id) : await supabase.from("contestants").insert(full);
  done("/admin/contestants", error);
}

export async function deleteContestant(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("contestants").delete().eq("id", String(formData.get("id")));
  done("/admin/contestants", error && { message: error.code === "23503" ? "Someone has a ticket or bet on this contestant, so it can't be deleted." : error.message });
}

// ── Results (private staging → approve & publish) ────────────
export async function stageResults(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { data: cs } = await supabase.from("contestants").select("id, number, name").returns<Pick<Contestant, "id" | "number" | "name">[]>();
  const { rows, errors } = parseResults(text(formData, "results") ?? "", cs ?? []);
  if (errors.length) done("/admin/results?reveal=1", { message: errors.slice(0, 2).join(" · ") });
  const source = text(formData, "source") ?? "Manual entry";
  for (const r of rows) {
    const { error } = await supabase.from("contestant_results").upsert({
      contestant_id: r.contestant_id, eliminated_episode: r.eliminated_episode, finish_position: r.finish_position,
      source, updated_at: new Date().toISOString(),
    });
    if (error) done("/admin/results?reveal=1", error);
  }
  done("/admin/results?reveal=1", null, "saved");
}

export async function setWinner(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = text(formData, "contestant_id");
  const { error: e1 } = await supabase.from("contestant_results").update({ is_winner: false }).eq("is_winner", true);
  if (e1) done("/admin/results?reveal=1", e1);
  if (id) {
    const { error } = await supabase.from("contestant_results").upsert({ contestant_id: id, is_winner: true, eliminated_episode: null, updated_at: new Date().toISOString() });
    done("/admin/results?reveal=1", error);
  }
  done("/admin/results?reveal=1");
}

export async function approveResults(formData: FormData) {
  const { supabase } = await requireAdmin();
  const through = Math.trunc(Number(formData.get("through")));
  const crown = formData.get("crown") === "on";
  const back = `/admin/results?reveal=1&through=${through}`;

  // Prop answers chosen on the same screen ("prop:<question id>" → option or "void").
  const answers = [...formData.entries()]
    .filter(([k, v]) => k.startsWith("prop:") && String(v) !== "")
    .map(([k, v]) => ({ id: k.slice(5), answer: String(v) }));
  if (answers.length) {
    // Betting on a prop must be closed before it can be settled.
    const { data: qs } = await supabase.from("questions").select("id, round_id").in("id", answers.map((a) => a.id));
    const roundIds = [...new Set((qs ?? []).map((q) => q.round_id).filter(Boolean))] as string[];
    const nowIso = new Date().toISOString();
    const { data: rs } = roundIds.length
      ? await supabase.from("betting_rounds").select("*").in("id", roundIds).returns<Round[]>()
      : { data: [] as Round[] };
    for (const r of rs ?? []) {
      if (r.status === "open" && (!r.closes_at || r.closes_at > nowIso)) {
        await supabase.from("betting_rounds").update({ closes_at: nowIso }).eq("id", r.id);
      }
    }
    for (const a of answers) {
      const { error } = await supabase.rpc("resolve_question", {
        p_question: a.id, p_correct: a.answer === "void" ? null : Number(a.answer),
      });
      if (error) done(back, { message: `Prop bet: ${error.message}` });
    }
  }

  // Survival bets, eliminations, jackpot tickets, snapshot (after the props,
  // so BeastCredit and the leaderboard include prop payouts).
  const { data, error } = await supabase.rpc("approve_results", { p_through: through, p_crown_winner: crown });
  if (error) done(back, error);
  // Draft a Journal edition for each newly settled round. Failure here never
  // affects the results, which are already committed.
  for (const roundId of ((data as { rounds?: string[] })?.rounds ?? [])) {
    await draftEdition(supabase, roundId, { overwrite: false });
  }
  done("/admin/results", null, "published");
}

// ── Journal ──────────────────────────────────────────────────
export async function generateJournal(formData: FormData) {
  const { supabase } = await requireAdmin();
  const res = await draftEdition(supabase, String(formData.get("round_id")), { overwrite: true });
  done("/admin/journal", res.ok ? null : { message: res.note }, "journal");
}

export async function saveJournal(formData: FormData) {
  const { supabase } = await requireAdmin();
  const headline = text(formData, "headline");
  const body = text(formData, "body");
  if (!headline || !body) done("/admin/journal", { message: "Headline and body are required." });
  const { error } = await supabase.from("journal_editions").update({
    headline: headline.slice(0, 200), body: body.slice(0, 20000), updated_at: new Date().toISOString(),
  }).eq("id", String(formData.get("id")));
  done("/admin/journal", error);
}

// ── Tracker auto-fill ────────────────────────────────────────
/** Stage (as drafts) the eliminations the tracker lists for episodes you've
 *  watched but not published. Never approves anything. */
export async function stageFromTracker() {
  const { supabase } = await requireAdmin();
  const back = "/admin/results?reveal=1&tracker=1";
  const { data: st } = await supabase.from("season_settings").select("watched_through, published_through").eq("id", 1)
    .maybeSingle<{ watched_through: number; published_through: number }>();
  const published = st?.published_through ?? 0;
  const watched = Math.max(st?.watched_through ?? 0, published);
  if (watched <= published) done(back, { message: "Nothing to fill: bump \"We've watched through\" first." });
  let rows;
  try { rows = await readTracker(watched); } catch (e) { done(back, { message: e instanceof Error ? e.message : "Couldn't read the tracker." }); }
  const [{ data: cs }, { data: staged }, { data: flags }] = await Promise.all([
    supabase.from("contestants").select("id, name, country, status, eliminated_episode"),
    supabase.from("contestant_results").select("contestant_id, eliminated_episode"),
    supabase.from("episode_flags").select("episode, no_eliminations"),
  ]);
  const cmp = compareTracker(rows, cs ?? [], staged ?? [], (flags ?? []).filter((f) => f.no_eliminations).map((f) => f.episode), published, watched);
  if (!cmp.toStage.length) done(back, { message: "The tracker has nothing new to stage for the episodes you've watched." });
  const now = new Date().toISOString();
  const { error } = await supabase.from("contestant_results").upsert(cmp.toStage.map((x) => ({
    contestant_id: x.id, eliminated_episode: x.ep, source: `${TRACKER_NAME} (check it)`, updated_at: now,
  })), { onConflict: "contestant_id" });
  done(back, error, "trackerStaged");
}

/** Player names only (never statuses) from the tracker, marked unverified.
 *  Names you typed yourself are never overwritten. */
export async function importNamesFromTracker() {
  const { supabase } = await requireAdmin();
  let rows;
  try { rows = await readTracker(0); } catch (e) { done("/admin/contestants", { message: e instanceof Error ? e.message : "Couldn't read the tracker." }); }
  const { data: cs } = await supabase.from("contestants").select("id, name, country, player_name, name_source")
    .returns<{ id: string; name: string; country: string | null; player_name: string | null; name_source: string | null }[]>();
  const byKey = new Map<string, (typeof cs & object)[number]>();
  for (const c of cs ?? []) { byKey.set(countryKey(c.name), c); if (c.country) byKey.set(countryKey(c.country), c); }
  const unmatched: string[] = [];
  let n = 0;
  for (const r of rows) {
    const c = byKey.get(countryKey(r.nation));
    const player = r.player.replace(/\s+/g, " ").trim();
    if (!c) { unmatched.push(r.nation); continue; }
    if (!player || /^(tba|tbc|unknown|-)$/i.test(player) || c.name_source === "admin" || c.player_name === player) continue;
    const { error } = await supabase.from("contestants").update({ player_name: player.slice(0, 80), name_source: "unverified" }).eq("id", c.id);
    if (error) done("/admin/contestants", error);
    n++;
  }
  done("/admin/contestants", unmatched.length
    ? { message: `Filled ${n} names. The tracker has nations the app doesn't: ${unmatched.join(", ")}.` } : null, "namesImported");
}

/** "We've watched through Episode N" — the spoiler line for everything. */
export async function setWatchedThrough(formData: FormData) {
  const { supabase } = await requireAdmin();
  const back = String(formData.get("back") ?? "/admin");
  const path = back.startsWith("/admin") ? back.split("?")[0] : "/admin";
  const ep = Math.trunc(Number(formData.get("watched_through")));
  if (!Number.isFinite(ep) || ep < 0 || ep > 99) done(path, { message: "Pick an episode between 0 and 99." });
  const { error } = await supabase.from("season_settings").update({ watched_through: ep }).eq("id", 1);
  done(path, error, "watchedThrough");
}

/** What happened on the show + optional lore, for the round's edition. */
export async function saveJournalNotes(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("journal_notes").upsert({
    round_id: String(formData.get("round_id")),
    show_notes: String(formData.get("show_notes") ?? "").trim().slice(0, 4000),
    lore: String(formData.get("lore") ?? "").trim().slice(0, 8000),
    updated_at: new Date().toISOString(),
  });
  done("/admin/journal", error, "notesSaved");
}

export async function setJournalPublished(formData: FormData) {
  const { supabase } = await requireAdmin();
  const publish = formData.get("publish") === "true";
  const { error } = await supabase.from("journal_editions").update({
    status: publish ? "published" : "draft", published_at: publish ? new Date().toISOString() : null,
  }).eq("id", String(formData.get("id")));
  done("/admin/journal", error, publish ? "journal" : "saved");
}

export async function reinstateContestant(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = String(formData.get("id"));
  await supabase.from("contestant_results").update({ eliminated_episode: null }).eq("contestant_id", id);
  const { error } = await supabase.from("contestants").update({ status: "active", eliminated_episode: null }).eq("id", id);
  done("/admin/results?reveal=1", error);
}

// ── "No eliminations this episode" ───────────────────────────
export async function setNoEliminations(formData: FormData) {
  const { supabase } = await requireAdmin();
  const episode = Math.trunc(Number(formData.get("episode")));
  const on = formData.get("on") === "true";
  const back = `/admin/results?reveal=1&through=${Math.trunc(Number(formData.get("through"))) || episode}`;
  const { error } = await supabase.rpc("set_no_eliminations", { p_episode: episode, p_on: on });
  done(back, error);
}

export async function postSpoilerFraud(formData: FormData) {
  const { supabase } = await requireAdmin();
  const who = text(formData, "user_id");
  const { error } = await supabase.rpc("post_spoiler_fraud", { p_user: who ?? null });
  done("/admin/rounds", error, "fraud");
}

export async function saveBreak(formData: FormData) {
  const { supabase } = await requireAdmin();
  const v = (k: string) => { const x = text(formData, k); return x ? fromLocalInput(x) : null; };
  const { error } = await supabase.from("season_settings").update({
    break_label: text(formData, "break_label"), break_starts_at: v("break_starts_at"),
    break_ends_at: v("break_ends_at"), break_back_at: v("break_back_at"), updated_at: new Date().toISOString(),
  }).eq("id", 1);
  done("/admin/season", error);
}

export async function setExitReason(formData: FormData) {
  const { supabase } = await requireAdmin();
  const reason = String(formData.get("exit_reason"));
  if (!["eliminated", "quit", "medical"].includes(reason)) done("/admin/results?reveal=1", { message: "Pick how they left." });
  const { error } = await supabase.from("contestant_results").update({ exit_reason: reason, updated_at: new Date().toISOString() })
    .eq("contestant_id", String(formData.get("contestant_id")));
  done("/admin/results?reveal=1", error);
}

export async function voidGoingHome(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("void_going_home_bet", { p_bet: String(formData.get("id")) });
  done("/admin/results?reveal=1", error, "saved");
}

/** "Country | Player name" lines (or tab / comma separated). Matched by
 *  country, then by contestant name. Only names are written: numbers, IDs
 *  and statuses are never touched. Imported names are marked unverified. */
export async function importPlayerNames(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { data: cs } = await supabase.from("contestants").select("id, name, country").returns<{ id: string; name: string; country: string | null }[]>();
  const norm = (x: string) => x.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  const byKey = new Map<string, string>();
  for (const c of cs ?? []) { byKey.set(norm(c.name), c.id); if (c.country) byKey.set(norm(c.country), c.id); }
  const unmatched: string[] = [];
  let n = 0;
  for (const line of (text(formData, "names") ?? "").split(/\r?\n/)) {
    const parts = line.split(/\s*[|\t]\s*|\s*,\s*(?=[^,]*$)/).map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const [country, player] = parts;
    const id = byKey.get(norm(country));
    if (!id) { unmatched.push(country); continue; }
    const { error } = await supabase.from("contestants").update({ player_name: player.slice(0, 80), name_source: "unverified" }).eq("id", id);
    if (error) done("/admin/contestants", error);
    n++;
  }
  done("/admin/contestants", unmatched.length ? { message: `Saved ${n}. No match for: ${unmatched.slice(0, 8).join(", ")}${unmatched.length > 8 ? "…" : ""}` } : null);
}

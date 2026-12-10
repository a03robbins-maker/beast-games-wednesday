import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { currentRound, getEvents, getRounds, roundAccepting } from "@/lib/data";
import { formatEpisodes } from "@/lib/economy";
import { formatDateTime } from "@/lib/format";
import { pickNextEvent } from "@/lib/season";
import { SubmitButton } from "@/components/Buttons";
import { closeNow, openNow } from "./economy-actions";

type FeedbackRow = {
  id: string;
  rating: number | null;
  message: string;
  created_at: string;
  profiles: { display_name: string | null; email: string } | null;
  events: { title: string } | null;
};

export default async function AdminHome() {
  const { supabase } = await requireAdmin();

  const count = (table: string) =>
    supabase.from(table).select("*", { count: "exact", head: true }).then((r) => r.count ?? 0);

  const nowIso = new Date().toISOString();
  const [rounds, allEvents, drafts] = await Promise.all([
    getRounds(supabase),
    getEvents(supabase),
    supabase.from("journal_editions").select("*", { count: "exact", head: true }).eq("status", "draft").then((r) => r.count ?? 0),
  ]);
  const round = currentRound(rounds);
  const nextParty = pickNextEvent(allEvents);
  const awaiting = rounds.filter((r) => r.status === "open" && r.opens_at && r.opens_at <= nowIso && !roundAccepting(r));
  const [members, events, episodes, { data: feedback }, unsettled, photos, contestants, volunteers] = await Promise.all([
    count("profiles"),
    count("events"),
    count("episodes"),
    supabase
      .from("feedback")
      .select("id, rating, message, created_at, profiles(display_name, email), events(title)")
      .order("created_at", { ascending: false })
      .limit(50)
      .returns<FeedbackRow[]>(),
    supabase.from("questions").select("*", { count: "exact", head: true }).eq("status", "open").lte("locks_at", nowIso).then((r) => r.count ?? 0),
    supabase.from("profiles").select("*", { count: "exact", head: true }).not("avatar_url", "is", null).eq("photo_approved", false).then((r) => r.count ?? 0),
    count("contestants"),
    count("host_volunteers"),
  ]);
  const todo = [
    !nextParty && { href: "/admin/events", text: "No upcoming watch party: schedule one" },
    !round && { href: "/admin/rounds", text: "No betting round open or scheduled: create one" },
    awaiting.length > 0 && { href: "/admin/results", text: `${awaiting.map((r) => r.name).join(", ")} closed: approve results after you watch` },
    drafts > 0 && { href: "/admin/journal", text: `${drafts} Beast Street Journal draft${drafts > 1 ? "s" : ""} to review and publish` },
    unsettled > 0 && { href: "/admin/questions", text: `${unsettled} prop bet${unsettled > 1 ? "s" : ""} past the deadline: settle them` },
    photos > 0 && { href: "/admin/members", text: `${photos} member photo${photos > 1 ? "s" : ""} awaiting approval` },
    contestants === 0 && { href: "/admin/contestants", text: "No contestants yet: import them so members can lock in Mega Jackpot tickets" },
    volunteers > 0 && { href: "/admin/events", text: `${volunteers} host volunteer offer${volunteers > 1 ? "s" : ""}` },
  ].filter(Boolean) as { href: string; text: string }[];

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Control Room</h1>
      <section className="card stack">
        <h2>This week</h2>
        <div className="small">🍿 {nextParty ? <>{nextParty.title} · {formatDateTime(nextParty.starts_at)}</> : "No party scheduled"}</div>
        {round ? (
          <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
            <span className="small">💸 {round.name} · {formatEpisodes(round.episodes)} · <strong>{roundAccepting(round) ? "OPEN" : "closed"}</strong></span>
            <form action={roundAccepting(round) ? closeNow : openNow}>
              <input type="hidden" name="id" value={round.id} />
              <SubmitButton className={roundAccepting(round) ? "danger" : "btn-gold"}>{roundAccepting(round) ? "■ Close betting" : "▶ Open betting"}</SubmitButton>
            </form>
          </div>
        ) : <div className="small">💸 No round</div>}
      </section>
      {todo.length > 0 && (
        <section className="card card-gold stack">
          <h2>Needs attention</h2>
          {todo.map((t) => <Link key={t.href} href={t.href}>→ {t.text}</Link>)}
        </section>
      )}
      <div className="grid">
        <div className="card"><h2>{members}</h2><span className="muted">members</span></div>
        <div className="card"><h2>{events}</h2><span className="muted">watch nights</span></div>
        <div className="card"><h2>{episodes}</h2><span className="muted">episodes</span></div>
      </div>
      <section className="card">
        <h2>Recent feedback</h2>
        {feedback?.length ? (
          <table>
            <thead><tr><th>When</th><th>From</th><th>Night</th><th>Rating</th><th>Message</th></tr></thead>
            <tbody>
              {feedback.map((f) => (
                <tr key={f.id}>
                  <td>{formatDateTime(f.created_at)}</td>
                  <td>{f.profiles?.display_name || f.profiles?.email}</td>
                  <td>{f.events?.title ?? "—"}</td>
                  <td>{f.rating ? "★".repeat(f.rating) : "—"}</td>
                  <td style={{ whiteSpace: "pre-wrap" }}>{f.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">No feedback yet.</p>
        )}
      </section>
    </div>
  );
}

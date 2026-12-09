import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import type { Attendance, Episode, Profile, WatchEvent } from "@/lib/types";
import { FeedbackForm } from "@/components/FeedbackForm";
import { setRsvp } from "./actions";

type AttendanceWithProfile = Attendance & { profiles: Pick<Profile, "display_name" | "email"> | null };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await getCurrentUser();

  const { data: event } = await supabase.from("events").select("*").eq("id", id).maybeSingle<WatchEvent>();
  if (!event) notFound();

  const [{ data: episodes }, { data: rsvps }] = await Promise.all([
    supabase.from("episodes").select("*").eq("event_id", id).order("number").returns<Episode[]>(),
    user
      ? supabase
          .from("attendance")
          .select("*, profiles(display_name, email)")
          .eq("event_id", id)
          .returns<AttendanceWithProfile[]>()
      : Promise.resolve({ data: [] as AttendanceWithProfile[] }),
  ]);

  const mine = rsvps?.find((r) => r.user_id === user?.id)?.rsvp;
  const going = (rsvps ?? []).filter((r) => r.rsvp === "going");
  const maybe = (rsvps ?? []).filter((r) => r.rsvp === "maybe");
  const name = (r: AttendanceWithProfile) => r.profiles?.display_name || r.profiles?.email || "Member";

  return (
    <main className="stack" style={{ gap: 20 }}>
      <p><Link href="/">← All watch nights</Link></p>
      <div>
        <h1>{event.title}</h1>
        <p style={{ margin: 0 }}>{formatDateTime(event.starts_at)}</p>
        {event.location && <p className="muted" style={{ margin: 0 }}>{event.location}</p>}
      </div>
      {event.notes && <div className="card" style={{ whiteSpace: "pre-wrap" }}>{event.notes}</div>}

      <section className="card stack">
        <h2>Episodes</h2>
        {episodes?.length ? (
          episodes.map((ep) => (
            <div key={ep.id}>
              <strong>Episode {ep.number}: {ep.title}</strong>
              {ep.description && <div className="muted">{ep.description}</div>}
            </div>
          ))
        ) : (
          <p className="muted" style={{ margin: 0 }}>Episodes to be announced.</p>
        )}
      </section>

      {user ? (
        <>
          <section className="card stack">
            <h2>Are you coming?</h2>
            <div className="row">
              {(["going", "maybe", "not_going"] as const).map((r) => (
                <form key={r} action={setRsvp.bind(null, event.id, r)}>
                  <button type="submit" className={mine === r ? "" : "secondary"} aria-pressed={mine === r}>
                    {r === "going" ? "Going" : r === "maybe" ? "Maybe" : "Can't make it"}
                  </button>
                </form>
              ))}
            </div>
            <div className="muted">
              Going ({going.length}): {going.map(name).join(", ") || "nobody yet"}
              {maybe.length > 0 && <> · Maybe ({maybe.length}): {maybe.map(name).join(", ")}</>}
            </div>
          </section>

          <section className="card stack">
            <h2>Feedback</h2>
            <FeedbackForm eventId={event.id} />
          </section>
        </>
      ) : (
        <p>
          <Link href={`/login?next=/events/${event.id}`}>Sign in</Link> to RSVP and leave feedback.
        </p>
      )}
    </main>
  );
}

import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getEvents } from "@/lib/data";
import { formatLongDate, formatShortDate, formatTime } from "@/lib/format";
import { PARTY_LENGTH_MS, RSVP_LABELS, directionsUrl, googleCalendarUrl, pickNextEvent } from "@/lib/season";
import type { Attendance, Episode, Profile } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { SubmitButton } from "@/components/Buttons";
import { Countdown } from "@/components/Countdown";
import { FeedbackForm } from "@/components/FeedbackForm";
import { RsvpForm } from "./RsvpForm";
import { toggleVolunteer } from "./actions";

export const dynamic = "force-dynamic";

type Guest = Attendance & { profiles: Pick<Profile, "display_name" | "email" | "avatar_url"> | null };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await getCurrentUser();
  const events = await getEvents(supabase);
  const event = events.find((e) => e.id === id);
  if (!event) notFound();
  const now = Date.now();
  const next = pickNextEvent(events, now);
  const start = new Date(event.starts_at).getTime();
  const isPast = start + PARTY_LENGTH_MS <= now;

  const [{ data: episodes }, guestsRes, privRes, hostRes, volRes] = await Promise.all([
    supabase.from("episodes").select("*").eq("event_id", id).order("number").returns<Episode[]>(),
    user
      ? supabase.from("attendance").select("*, profiles(display_name, email, avatar_url)").eq("event_id", id).returns<Guest[]>()
      : Promise.resolve({ data: [] as Guest[] }),
    user ? supabase.from("event_private").select("address").eq("event_id", id).maybeSingle<{ address: string | null }>() : Promise.resolve({ data: null }),
    user && event.host_id
      ? supabase.from("profiles").select("display_name, avatar_url").eq("id", event.host_id).maybeSingle<Pick<Profile, "display_name" | "avatar_url">>()
      : Promise.resolve({ data: null }),
    user ? supabase.from("host_volunteers").select("user_id").eq("event_id", id) : Promise.resolve({ data: [] as { user_id: string }[] }),
  ]);
  const guests = guestsRes.data ?? [];
  const address = privRes.data?.address ?? null;
  const hostName = event.host_name || hostRes.data?.display_name || null;
  const volunteers = volRes.data ?? [];
  const mine = guests.find((g) => g.user_id === user?.id);
  const iVolunteered = volunteers.some((v) => v.user_id === user?.id);
  const name = (g: Guest) => g.profiles?.display_name || g.profiles?.email?.split("@")[0] || "Member";
  const by = (r: string) => guests.filter((g) => g.rsvp === r);
  const snacks = guests.filter((g) => g.rsvp !== "not_going" && g.bringing === "yes" && g.snack);
  const host = (await headers()).get("host") ?? "beastgames.robbinz.space";
  const cal = { id: event.id, title: event.title, startsAt: event.starts_at, location: event.location, url: `/events/${event.id}` };

  return (
    <main className="theme-event stack" style={{ gap: 16 }}>
      <section className="card invite stack" style={{ justifyItems: "center" }}>
        <p className="kicker" style={{ margin: 0 }}>
          {event.id === next?.id ? "You are cordially summoned to" : isPast ? "Archived party" : "Upcoming party"}
        </p>
        <h1 style={{ margin: 0 }}>{event.title}</h1>
        <div className="when">{formatLongDate(event.starts_at)}</div>
        <div className="badge gold">Starts {formatTime(event.starts_at)}</div>
        {!isPast && <Countdown target={event.starts_at} serverNow={now} size="md" done="HAPPENING NOW" />}
        {isPast && <p className="muted" style={{ margin: 0 }}>This party is history. Legends were made.</p>}
        <div className="row" style={{ justifyContent: "center" }}>
          <a className="btn secondary" href={`/events/${event.id}/calendar.ics`}>📅 Apple · Outlook</a>
          <a className="btn secondary" href={googleCalendarUrl({ ...cal, url: `https://${host}/events/${event.id}` })} target="_blank" rel="noopener">📅 Google</a>
        </div>
      </section>

      {user ? (
        <>
          {!isPast && (
            <section className="card stack">
              <h2>Are you coming?</h2>
              <RsvpForm eventId={event.id} rsvp={mine?.rsvp ?? null} bringing={mine?.bringing ?? null} snack={mine?.snack ?? null} />
            </section>
          )}

          <section className="card stack">
            <h2>The venue</h2>
            <div className="row">
              {hostName ? (
                <>
                  <Avatar name={hostName} url={event.host_id ? hostRes.data?.avatar_url : null} size={48} />
                  <div><div className="muted small">Hosted by</div><strong>{hostName}</strong></div>
                </>
              ) : (
                <span className="muted">Host to be announced. Could it be you?</span>
              )}
            </div>
            {address ? (
              <div className="row between">
                <span>{address}</span>
                <a className="btn" href={directionsUrl(address)} target="_blank" rel="noopener">🧭 Directions</a>
              </div>
            ) : event.location ? (
              <p style={{ margin: 0 }}>{event.location}</p>
            ) : (
              <p className="muted" style={{ margin: 0 }}>Address coming soon.</p>
            )}
            {event.notes && <div className="banner" style={{ whiteSpace: "pre-wrap", fontWeight: 500 }}>📝 {event.notes}</div>}
            {!isPast && (
              <form action={toggleVolunteer}>
                <input type="hidden" name="event_id" value={event.id} />
                <input type="hidden" name="on" value={String(!iVolunteered)} />
                <SubmitButton className="secondary" pending="Filing…">
                  {iVolunteered ? "✓ You offered to host (withdraw)" : "🏠 Volunteer to host"}
                </SubmitButton>
              </form>
            )}
          </section>

          <section className="card stack">
            <h2>Tonight&apos;s episodes</h2>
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

          <section className="card stack">
            <h2>Guest list</h2>
            {(["going", "maybe", "not_going"] as const).map((r) => (
              <div key={r} className="stack" style={{ gap: 6 }}>
                <strong>{RSVP_LABELS[r]} ({by(r).length})</strong>
                {by(r).length ? (
                  <div className="guest-list">
                    {by(r).map((g) => (
                      <div key={g.user_id} className="guest">
                        <Avatar name={name(g)} url={g.profiles?.avatar_url} size={32} />
                        <span>{name(g)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="muted small">Nobody yet.</span>
                )}
              </div>
            ))}
          </section>

          <section className="card stack">
            <h2>Snack roster</h2>
            {snacks.length ? (
              snacks.map((g) => (
                <div key={g.user_id} className="row between">
                  <span>🍿 {g.snack}</span>
                  <span className="muted small">{name(g)}</span>
                </div>
              ))
            ) : (
              <p className="muted" style={{ margin: 0 }}>No snacks pledged. This is a crisis.</p>
            )}
          </section>

          {start <= now && (
            // Feedback opens once the party has started.
            <section className="card stack">
              <h2>Feedback</h2>
              <FeedbackForm eventId={event.id} />
            </section>
          )}
        </>
      ) : (
        <p className="center">
          <Link className="btn btn-gold" href={`/login?next=/events/${event.id}`}>Enter the Arena to RSVP</Link>
        </p>
      )}

      <section className="card stack">
        <h2>The schedule</h2>
        <div className="schedule">
          {events.map((e) => {
            const past = new Date(e.starts_at).getTime() + PARTY_LENGTH_MS <= now;
            return (
              <Link key={e.id} href={`/events/${e.id}`} className={`${e.id === event.id ? "current" : ""} ${past ? "past" : ""}`}>
                <strong>{e.title}</strong>
                <span className="muted">{formatShortDate(e.starts_at)} · {formatTime(e.starts_at)}</span>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}

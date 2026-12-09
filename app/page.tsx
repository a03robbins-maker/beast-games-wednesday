import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import type { Attendance, Episode, WatchEvent } from "@/lib/types";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const { supabase, user } = await getCurrentUser();

  const [{ data: events }, { data: episodes }, { data: mine }] = await Promise.all([
    supabase.from("events").select("*").order("starts_at").returns<WatchEvent[]>(),
    supabase.from("episodes").select("*").order("number").returns<Episode[]>(),
    user
      ? supabase.from("attendance").select("*").eq("user_id", user.id).returns<Attendance[]>()
      : Promise.resolve({ data: [] as Attendance[] }),
  ]);

  const now = Date.now();
  // A watch night counts as "next" until 4 hours after it starts.
  const nextId = events?.find((e) => new Date(e.starts_at).getTime() + 4 * 3600e3 > now)?.id;

  return (
    <main>
      {error === "admins-only" && <p className="error">That page is for admins only.</p>}
      <h1>Beast Games Season 3 watch nights</h1>
      <p className="muted">
        Every Wednesday, December 16, 2026 through January 13, 2027.
        {!user && (
          <>
            {" "}
            <Link href="/login">Sign in</Link> to RSVP and leave feedback.
          </>
        )}
      </p>

      <div className="grid">
        {(events ?? []).map((e) => {
          const eps = (episodes ?? []).filter((ep) => ep.event_id === e.id);
          const rsvp = mine?.find((a) => a.event_id === e.id)?.rsvp;
          return (
            <Link key={e.id} href={`/events/${e.id}`} className="card stack" style={{ color: "inherit" }}>
              <div className="row">
                <h3 style={{ margin: 0 }}>{e.title}</h3>
                {e.id === nextId && <span className="badge next">Next up</span>}
              </div>
              <div>{formatDateTime(e.starts_at)}</div>
              {e.location && <div className="muted">{e.location}</div>}
              {eps.length > 0 && (
                <div className="muted">
                  {eps.map((ep) => `Ep ${ep.number}: ${ep.title}`).join(" · ")}
                </div>
              )}
              {rsvp && <span className="badge">You: {rsvp.replace("_", " ")}</span>}
            </Link>
          );
        })}
      </div>
      {events?.length === 0 && <p className="muted">No watch nights scheduled yet.</p>}
    </main>
  );
}

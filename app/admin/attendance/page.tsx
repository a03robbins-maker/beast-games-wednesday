import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import type { Attendance, Profile, WatchEvent } from "@/lib/types";
import { RSVP_LABELS } from "@/lib/season";
import { getSettings } from "@/lib/data";
import { setAttended, setBroughtSnacks } from "../actions";

export default async function AdminAttendance({
  searchParams,
}: {
  searchParams: Promise<{ event?: string }>;
}) {
  const { supabase } = await requireAdmin();
  const { event: selected } = await searchParams;

  const { data: events } = await supabase.from("events").select("*").order("starts_at").returns<WatchEvent[]>();
  const now = Date.now();
  const event =
    events?.find((e) => e.id === selected) ??
    events?.findLast((e) => new Date(e.starts_at).getTime() <= now) ??
    events?.[0];

  if (!event) return <p className="muted">Add a watch night first.</p>;

  const [{ data: members }, { data: rows }, settings] = await Promise.all([
    supabase.from("profiles").select("*").is("removed_at", null).order("display_name").returns<Profile[]>(),
    supabase.from("attendance").select("*").eq("event_id", event.id).returns<Attendance[]>(),
    getSettings(supabase),
  ]);
  const attBonus = settings.attendance_bonus ?? 100;
  const snackBonus = settings.snack_bonus ?? 50;
  const byUser = new Map((rows ?? []).map((r) => [r.user_id, r]));
  const attendedCount = (rows ?? []).filter((r) => r.attended).length;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>RSVPs &amp; snacks</h1>
      <div className="row">
        {(events ?? []).map((e) => (
          <Link key={e.id} href={`/admin/attendance?event=${e.id}`}
            className={`badge ${e.id === event.id ? "next" : ""}`}>
            {e.title}
          </Link>
        ))}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        {event.title} · {formatDateTime(event.starts_at)} · {(rows ?? []).filter((r) => r.rsvp === "going").length} going · {attendedCount} attended
      </p>
      <p className="small muted" style={{ margin: 0 }}>
        Marking someone attended pays a {attBonus} BB bonus; &ldquo;Brought snacks&rdquo; pays {snackBonus} BB. Unticking takes it back. Change the amounts on Season &amp; jackpot.
      </p>
      <div className="card" style={{ overflowX: "auto" }}>
        <table>
          <thead><tr><th>Member</th><th>RSVP</th><th>Bringing</th><th>Attended (+{attBonus})</th><th>Snacks (+{snackBonus})</th></tr></thead>
          <tbody>
            {(members ?? []).map((m) => {
              const row = byUser.get(m.id);
              return (
                <tr key={m.id}>
                  <td>{m.display_name || m.email}</td>
                  <td>{row ? RSVP_LABELS[row.rsvp] : <span className="muted">no reply</span>}</td>
                  <td>{row?.bringing === "yes" ? row.snack : <span className="muted">—</span>}</td>
                  <td>
                    <form action={setAttended}>
                      <input type="hidden" name="event_id" value={event.id} />
                      <input type="hidden" name="user_id" value={m.id} />
                      <input type="hidden" name="attended" value={String(!row?.attended)} />
                      <button type="submit" className={row?.attended ? "" : "secondary"} aria-pressed={!!row?.attended}>
                        {row?.attended ? "✓ Attended" : "Mark attended"}
                      </button>
                    </form>
                  </td>
                  <td>
                    <form action={setBroughtSnacks}>
                      <input type="hidden" name="event_id" value={event.id} />
                      <input type="hidden" name="user_id" value={m.id} />
                      <input type="hidden" name="brought" value={String(!row?.brought_snacks)} />
                      <button type="submit" className={row?.brought_snacks ? "" : "secondary"} aria-pressed={!!row?.brought_snacks}>
                        {row?.brought_snacks ? "✓ Brought snacks" : row?.bringing === "yes" ? "Brought snacks?" : "Mark snacks"}
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import { requireAdmin } from "@/lib/auth";
import { formatDateTime, toLocalInput } from "@/lib/format";
import type { WatchEvent } from "@/lib/types";
import { deleteEvent, saveEvent } from "../actions";

function EventForm({ event }: { event?: WatchEvent }) {
  return (
    <form action={saveEvent} className="stack">
      {event && <input type="hidden" name="id" value={event.id} />}
      <div className="grid">
        <label>Title<input name="title" required defaultValue={event?.title} /></label>
        <label>
          Starts ({process.env.NEXT_PUBLIC_TIMEZONE || "America/New_York"})
          <input type="datetime-local" name="starts_at" required
            defaultValue={event ? toLocalInput(event.starts_at) : undefined} />
        </label>
        <label>Location<input name="location" defaultValue={event?.location ?? ""} /></label>
      </div>
      <label>Notes<textarea name="notes" defaultValue={event?.notes ?? ""} /></label>
      <div><button type="submit">{event ? "Save changes" : "Add watch night"}</button></div>
    </form>
  );
}

export default async function AdminEvents() {
  const { supabase } = await requireAdmin();
  const { data: events } = await supabase.from("events").select("*").order("starts_at").returns<WatchEvent[]>();

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Watch nights</h1>
      {(events ?? []).map((e) => (
        <details key={e.id} className="card">
          <summary><strong>{e.title}</strong> <span className="muted">· {formatDateTime(e.starts_at)}</span></summary>
          <div className="stack" style={{ marginTop: 14 }}>
            <EventForm event={e} />
            <form action={deleteEvent}>
              <input type="hidden" name="id" value={e.id} />
              <button type="submit" className="danger">Delete watch night</button>
            </form>
          </div>
        </details>
      ))}
      <section className="card">
        <h2>Add a watch night</h2>
        <EventForm />
      </section>
    </div>
  );
}

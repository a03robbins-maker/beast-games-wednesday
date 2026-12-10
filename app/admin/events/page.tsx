import { requireAdmin } from "@/lib/auth";
import { formatDateTime, toLocalInput } from "@/lib/format";
import type { Profile, WatchEvent } from "@/lib/types";
import { SubmitButton } from "@/components/Buttons";
import { deleteEvent, saveEvent } from "../actions";

type Member = Pick<Profile, "id" | "display_name" | "email">;

function EventForm({ event, members, address }: { event?: WatchEvent; members: Member[]; address?: string | null }) {
  return (
    <form action={saveEvent} className="stack">
      {event && <input type="hidden" name="id" value={event.id} />}
      <div className="grid">
        <label>Title<input name="title" required defaultValue={event?.title} /></label>
        <label>
          Starts (Central Time)
          <input type="datetime-local" name="starts_at" required defaultValue={event ? toLocalInput(event.starts_at) : undefined} />
        </label>
        <label>
          Host (member)
          <select name="host_id" defaultValue={event?.host_id ?? ""}>
            <option value="">— none —</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.display_name || m.email}</option>)}
          </select>
        </label>
        <label>Host name shown (optional override)<input name="host_name" defaultValue={event?.host_name ?? ""} maxLength={80} /></label>
        <label>Public location label (anyone can see)<input name="location" defaultValue={event?.location ?? ""} placeholder="e.g. Alex's place" /></label>
        <label>Street address (signed-in members only)<input name="address" defaultValue={address ?? ""} maxLength={300} /></label>
      </div>
      <label className="row" style={{ gap: 8 }}>
        <input type="checkbox" name="cancelled" defaultChecked={!!event?.cancelled} style={{ width: "auto" }} /> Cancelled / skipped (hidden from the homepage)
      </label>
      <label>Host notes<textarea name="notes" defaultValue={event?.notes ?? ""} placeholder="Parking, door code, bring a chair…" /></label>
      <div><SubmitButton pending="Saving…">{event ? "Save changes" : "Add watch party"}</SubmitButton></div>
    </form>
  );
}

export default async function AdminEvents() {
  const { supabase } = await requireAdmin();
  const [{ data: events }, { data: members }, { data: priv }, { data: vols }] = await Promise.all([
    supabase.from("events").select("*").order("starts_at").returns<WatchEvent[]>(),
    supabase.from("profiles").select("id, display_name, email").order("display_name").returns<Member[]>(),
    supabase.from("event_private").select("event_id, address").returns<{ event_id: string; address: string | null }[]>(),
    supabase.from("host_volunteers").select("event_id, user_id").returns<{ event_id: string; user_id: string }[]>(),
  ]);
  const who = (id: string) => (members ?? []).find((m) => m.id === id);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Watch parties</h1>
      <p className="muted" style={{ margin: 0 }}>All times are Central Time. The site&apos;s “Next event” moves on 5 hours after each start.</p>
      {(events ?? []).map((e) => {
        const v = (vols ?? []).filter((x) => x.event_id === e.id);
        return (
          <details key={e.id} className="card">
            <summary>
              <strong>{e.title}</strong> <span className="muted">· {formatDateTime(e.starts_at)}</span>
              {v.length > 0 && <span className="badge gold" style={{ marginLeft: 8 }}>{v.length} host volunteer{v.length > 1 ? "s" : ""}</span>}
            </summary>
            <div className="stack" style={{ marginTop: 14 }}>
              {v.length > 0 && (
                <p className="banner" style={{ margin: 0 }}>
                  🏠 Volunteered to host: {v.map((x) => who(x.user_id)?.display_name || who(x.user_id)?.email || "Member").join(", ")}
                </p>
              )}
              <EventForm event={e} members={members ?? []} address={priv?.find((p) => p.event_id === e.id)?.address} />
              <form action={deleteEvent}>
                <input type="hidden" name="id" value={e.id} />
                <SubmitButton className="danger" confirm={`Delete ${e.title}? RSVPs for it are deleted too.`}>Delete watch party</SubmitButton>
              </form>
            </div>
          </details>
        );
      })}
      <section className="card">
        <h2>Add a watch party</h2>
        <EventForm members={members ?? []} />
      </section>
    </div>
  );
}

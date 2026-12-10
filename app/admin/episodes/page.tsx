import { requireAdmin } from "@/lib/auth";
import { formatDateTime, toLocalInput } from "@/lib/format";
import type { Episode, WatchEvent } from "@/lib/types";
import { deleteEpisode, saveEpisode } from "../actions";

function EpisodeForm({ episode, events, nextNumber }: { episode?: Episode; events: WatchEvent[]; nextNumber?: number }) {
  return (
    <form action={saveEpisode} className="stack">
      {episode && <input type="hidden" name="id" value={episode.id} />}
      <div className="grid">
        <label>Episode #<input type="number" name="number" min={1} required defaultValue={episode?.number ?? nextNumber} /></label>
        <label>Title<input name="title" required defaultValue={episode?.title} /></label>
        <label>
          Watch night
          <select name="event_id" defaultValue={episode?.event_id ?? ""}>
            <option value="">— Not scheduled —</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>{e.title} ({formatDateTime(e.starts_at)})</option>
            ))}
          </select>
        </label>
      </div>
      <label>Official release (CT)<input type="datetime-local" name="release_at" defaultValue={episode?.release_at ? toLocalInput(episode.release_at) : ""} /></label>
      <label>Description<textarea name="description" defaultValue={episode?.description ?? ""} /></label>
      <div><button type="submit">{episode ? "Save changes" : "Add episode"}</button></div>
    </form>
  );
}

export default async function AdminEpisodes() {
  const { supabase } = await requireAdmin();
  const [{ data: episodes }, { data: events }] = await Promise.all([
    supabase.from("episodes").select("*").order("number").returns<Episode[]>(),
    supabase.from("events").select("*").order("starts_at").returns<WatchEvent[]>(),
  ]);
  const eventTitle = (id: string | null) => events?.find((e) => e.id === id)?.title ?? "Not scheduled";
  const nextNumber = Math.max(0, ...(episodes ?? []).map((e) => e.number)) + 1;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Episodes</h1>
      {(episodes ?? []).map((ep) => (
        <details key={ep.id} className="card">
          <summary>
            <strong>Episode {ep.number}: {ep.title}</strong> <span className="muted">· {eventTitle(ep.event_id)}</span>
          </summary>
          <div className="stack" style={{ marginTop: 14 }}>
            <EpisodeForm episode={ep} events={events ?? []} />
            <form action={deleteEpisode}>
              <input type="hidden" name="id" value={ep.id} />
              <button type="submit" className="danger">Delete episode</button>
            </form>
          </div>
        </details>
      ))}
      <section className="card">
        <h2>Add an episode</h2>
        <EpisodeForm events={events ?? []} nextNumber={nextNumber} />
      </section>
    </div>
  );
}

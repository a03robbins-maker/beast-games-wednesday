import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SubmitButton } from "@/components/Buttons";
import { readTracker, TRACKER_NAME, TRACKER_URL } from "@/lib/tracker";
import { compareTracker } from "@/lib/tracker-parse";
import { stageFromTracker } from "../economy-actions";

/** Compares the tracker with the app, for episodes you've watched only.
 *  Loaded on request (?tracker=1); stages drafts, never approves. */
export async function TrackerPanel({ supabase, open, published, watched }:
  { supabase: SupabaseClient; open: boolean; published: number; watched: number }) {
  const intro = (
    <p className="small muted" style={{ margin: 0 }}>
      Reads the <a href={TRACKER_URL} target="_blank" rel="noreferrer">{TRACKER_NAME}</a> and keeps only Episodes 1–{watched || 0}.
      Anything later is thrown away before you see it. It only pre-fills drafts: you still check and approve.
    </p>
  );
  if (!open) {
    return (
      <section className="card stack">
        <h2 style={{ margin: 0 }}>🔎 Auto-fill from the tracker</h2>
        {intro}
        <div><Link href="/admin/results?reveal=1&tracker=1" className="btn secondary">Check the tracker through Episode {watched}</Link></div>
      </section>
    );
  }
  let error: string | null = null;
  let cmp: ReturnType<typeof compareTracker> | null = null;
  try {
    const rows = await readTracker(watched);
    const [{ data: cs }, { data: staged }, { data: flags }] = await Promise.all([
      supabase.from("contestants").select("id, name, country, status, eliminated_episode"),
      supabase.from("contestant_results").select("contestant_id, eliminated_episode"),
      supabase.from("episode_flags").select("episode, no_eliminations"),
    ]);
    cmp = compareTracker(rows, cs ?? [], staged ?? [], (flags ?? []).filter((f) => f.no_eliminations).map((f) => f.episode), published, watched);
  } catch (e) {
    error = e instanceof Error ? e.message : "Couldn't read the tracker.";
  }
  return (
    <section className="card stack" id="tracker">
      <h2 style={{ margin: 0 }}>🔎 Tracker check · Episodes 1–{watched}</h2>
      {intro}
      {error && <div className="notice bad">{error}</div>}
      {cmp && (
        <>
          {cmp.toStage.length > 0 ? (
            <form action={stageFromTracker} className="stack">
              <p style={{ margin: 0 }}><strong>{cmp.toStage.length}</strong> to stage as drafts:</p>
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {cmp.toStage.map((x) => <li key={x.id}>Ep {x.ep}: {x.nation} · {x.player}</li>)}
              </ul>
              <div><SubmitButton pending="Staging…">Stage these as drafts</SubmitButton></div>
            </form>
          ) : (
            <p className="small" style={{ margin: 0 }}>✅ Nothing new to stage{watched > published ? ` for Episode${watched - published > 1 ? `s ${published + 1}–${watched}` : ` ${watched}`}` : ""}.</p>
          )}
          {cmp.conflicts.length > 0 && (
            <div className="stack" style={{ gap: 6 }}>
              <p style={{ margin: 0 }}>⚠️ <strong>{cmp.conflicts.length}</strong> disagree with the app. Check against what you saw:</p>
              <table className="admin-table">
                <thead><tr><th>Player</th><th>Tracker</th><th>App</th></tr></thead>
                <tbody>
                  {cmp.conflicts.map((c) => (
                    <tr key={c.nation}><td>{c.nation}<div className="small muted">{c.player}</div></td><td>{c.tracker}</td><td>{c.app}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="small muted" style={{ margin: 0 }}>Nothing here changes on its own. Fix staged ones in step 1; published episodes need a correction.</p>
            </div>
          )}
          {cmp.unmatched.length > 0 && (
            <p className="small muted" style={{ margin: 0 }}>Tracker nations not in the app: {cmp.unmatched.slice(0, 12).join(", ")}{cmp.unmatched.length > 12 ? ` and ${cmp.unmatched.length - 12} more` : ""}.</p>
          )}
        </>
      )}
    </section>
  );
}

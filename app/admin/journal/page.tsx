import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getRounds } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import type { Journal } from "@/lib/types";
import { SubmitButton } from "@/components/Buttons";
import { formatEpisodes } from "@/lib/economy";
import { generateJournal, saveJournal, saveJournalNotes, setJournalPublished } from "../economy-actions";

export default async function AdminJournal() {
  const { supabase } = await requireAdmin();
  const [rounds, { data }, { data: notesRows }] = await Promise.all([
    getRounds(supabase),
    supabase.from("journal_editions").select("*").order("created_at", { ascending: false }).returns<Journal[]>(),
    supabase.from("journal_notes").select("round_id, show_notes, lore").returns<{ round_id: string; show_notes: string; lore: string }[]>(),
  ]);
  const notes = new Map((notesRows ?? []).map((n) => [n.round_id, n]));
  const real = rounds.filter((r) => !r.practice && r.status !== "void")
    .sort((a, b) => Math.min(...a.episodes) - Math.min(...b.episodes));
  const editions = data ?? [];
  const settled = rounds.filter((r) => r.status === "settled" && !r.practice);
  const missing = settled.filter((r) => !editions.some((e) => e.round_id === r.id));
  const aiReady = !!process.env.ANTHROPIC_API_KEY;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Beast Street Journal</h1>
      <p className="muted small" style={{ margin: 0 }}>
        A draft is written automatically when you approve results. Check it, edit if you like, then publish.
        AI: {aiReady ? "connected" : "not configured (template editions only — set ANTHROPIC_API_KEY in Vercel)"}.
      </p>
      <section className="card stack">
        <h2 style={{ margin: 0 }}>📝 Notes for the writer</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Jot down what happened in each round&apos;s episodes and the writer turns it into the 📺 On the show section
          (it never covers anything past that round&apos;s last episode). Lore is printed word for word as its own 🕵️ Lore Desk section.
          Save before you approve results, or save and press Regenerate.
        </p>
        {real.map((r) => {
          const n = notes.get(r.id);
          const filled = !!(n?.show_notes || n?.lore);
          return (
            <details key={r.id} className="stack">
              <summary><strong>{r.name}</strong> · {formatEpisodes(r.episodes)}{filled ? " · ✏️ notes saved" : ""}</summary>
              <form action={saveJournalNotes} className="stack" style={{ marginTop: 8 }}>
                <input type="hidden" name="round_id" value={r.id} />
                <label>📺 What happened on the show
                  <textarea name="show_notes" defaultValue={n?.show_notes ?? ""} rows={5} maxLength={4000}
                    placeholder="e.g. Ep 3: the big team challenge, who choked, who quit, the twist at the end…" />
                </label>
                <label>🕵️ Lore (optional)
                  <textarea name="lore" defaultValue={n?.lore ?? ""} rows={5} maxLength={8000} placeholder="Your conspiracy theories, inside jokes, newsroom gossip…" />
                </label>
                <div><SubmitButton className="secondary" pending="Saving…">Save notes</SubmitButton></div>
              </form>
            </details>
          );
        })}
        {real.length === 0 && <p className="muted small" style={{ margin: 0 }}>No rounds yet.</p>}
      </section>
      {missing.map((r) => (
        <form key={r.id} action={generateJournal} className="card row between">
          <input type="hidden" name="round_id" value={r.id} />
          <span>{r.name} has no edition yet.</span>
          <SubmitButton pending="Writing…">Generate</SubmitButton>
        </form>
      ))}
      {editions.map((j) => {
        const round = rounds.find((r) => r.id === j.round_id);
        return (
          <section key={j.id} className={`card stack ${j.status === "draft" ? "card-gold" : ""}`}>
            <div className="row between">
              <span className={`badge ${j.status === "published" ? "good" : ""}`}>{j.status === "published" ? "Published" : "Draft"} · {j.source}</span>
              <span className="small muted">{round?.name ?? "—"} · {formatDateTime(j.updated_at)}</span>
            </div>
            <form action={saveJournal} className="stack">
              <input type="hidden" name="id" value={j.id} />
              <label>Headline<input name="headline" defaultValue={j.headline} maxLength={200} required /></label>
              <label>Body<textarea name="body" defaultValue={j.body} rows={12} required /></label>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <SubmitButton className="secondary" pending="Saving…">Save edits</SubmitButton>
                <Link href={`/journal/${j.id}`} className="btn secondary">Preview</Link>
              </div>
            </form>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <form action={setJournalPublished}>
                <input type="hidden" name="id" value={j.id} />
                <input type="hidden" name="publish" value={String(j.status !== "published")} />
                <SubmitButton className={j.status === "published" ? "secondary" : "btn-gold"}>{j.status === "published" ? "Unpublish" : "Publish"}</SubmitButton>
              </form>
              {j.status === "draft" && j.round_id && (
                <form action={generateJournal}>
                  <input type="hidden" name="round_id" value={j.round_id} />
                  <SubmitButton className="link" pending="Rewriting…" confirm="Write a fresh draft? Edits you made to this one are replaced (your notes and lore are kept).">Regenerate</SubmitButton>
                </form>
              )}
            </div>
          </section>
        );
      })}
      {editions.length === 0 && missing.length === 0 && <p className="muted">No settled rounds yet.</p>}
    </div>
  );
}

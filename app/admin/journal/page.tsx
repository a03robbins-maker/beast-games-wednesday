import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getRounds } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import type { Journal } from "@/lib/types";
import { SubmitButton } from "@/components/Buttons";
import { generateJournal, saveJournal, setJournalPublished } from "../economy-actions";

export default async function AdminJournal() {
  const { supabase } = await requireAdmin();
  const [rounds, { data }] = await Promise.all([
    getRounds(supabase),
    supabase.from("journal_editions").select("*").order("created_at", { ascending: false }).returns<Journal[]>(),
  ]);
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
                  <SubmitButton className="link" pending="Rewriting…" confirm="Replace this draft with a fresh one?">Regenerate</SubmitButton>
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

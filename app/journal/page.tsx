import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { formatShortDate } from "@/lib/format";
import type { Journal } from "@/lib/types";
import { JournalArticle } from "@/components/JournalArticle";

export const metadata = { title: "Beast Street Journal" };
export const dynamic = "force-dynamic";

export default async function JournalPage() {
  const { supabase } = await requireUser("/journal");
  const { data } = await supabase.from("journal_editions").select("*").eq("status", "published")
    .order("published_at", { ascending: false }).returns<Journal[]>();
  const editions = data ?? [];
  const [latest, ...older] = editions;
  return (
    <main className="stack" style={{ gap: 16 }}>
      {latest ? (
        <JournalArticle j={latest} />
      ) : (
        <div className="card coming-soon stack">
          <span className="big-emoji" aria-hidden="true">📰</span>
          <h2>The presses are warming up</h2>
          <p className="muted" style={{ margin: 0 }}>The first edition of the Beast Street Journal prints after the first round of results.</p>
        </div>
      )}
      {older.length > 0 && (
        <section className="card stack">
          <h2>Archive</h2>
          {older.map((j) => (
            <Link key={j.id} href={`/journal/${j.id}`} className="row between" style={{ color: "inherit" }}>
              <span>{j.headline}</span>
              <span className="small muted">{formatShortDate(j.published_at ?? j.created_at)}</span>
            </Link>
          ))}
        </section>
      )}
    </main>
  );
}

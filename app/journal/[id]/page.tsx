import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import type { Journal } from "@/lib/types";
import { JournalArticle } from "@/components/JournalArticle";

export const dynamic = "force-dynamic";

export default async function EditionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser(`/journal/${id}`);
  // RLS: members see published editions only; the admin can preview drafts.
  const { data } = await supabase.from("journal_editions").select("*").eq("id", id).maybeSingle<Journal>();
  if (!data) notFound();
  return (
    <main className="stack" style={{ gap: 16 }}>
      {data.status === "draft" && <div className="notice bad">Draft preview. Members can&apos;t see this yet.</div>}
      <JournalArticle j={data} />
      <p className="center"><Link href="/journal">← All editions</Link></p>
    </main>
  );
}

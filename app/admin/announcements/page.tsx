import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { SubmitButton } from "@/components/Buttons";
import { addAnnouncement, deleteAnnouncement } from "../actions";

export default async function AdminAnnouncements() {
  const { supabase } = await requireAdmin();
  const { data } = await supabase.from("announcements").select("id, body, created_at").order("created_at", { ascending: false })
    .returns<{ id: string; body: string; created_at: string }[]>();

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Announcements</h1>
      <p className="muted" style={{ margin: 0 }}>The latest three run in the breaking-news ticker on the member hub.</p>
      <form action={addAnnouncement} className="card stack">
        <label>Announcement<input name="body" required maxLength={200} placeholder="Snack inspections begin at 6:45 sharp." /></label>
        <div><SubmitButton pending="Broadcasting…">Broadcast</SubmitButton></div>
      </form>
      {(data ?? []).map((a) => (
        <div key={a.id} className="card row between">
          <span>{a.body} <span className="small muted">· {formatDateTime(a.created_at)}</span></span>
          <form action={deleteAnnouncement}>
            <input type="hidden" name="id" value={a.id} />
            <SubmitButton className="danger">Delete</SubmitButton>
          </form>
        </div>
      ))}
    </div>
  );
}

import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";

type FeedbackRow = {
  id: string;
  rating: number | null;
  message: string;
  created_at: string;
  profiles: { display_name: string | null; email: string } | null;
  events: { title: string } | null;
};

export default async function AdminHome() {
  const { supabase } = await requireAdmin();

  const count = (table: string) =>
    supabase.from(table).select("*", { count: "exact", head: true }).then((r) => r.count ?? 0);

  const [members, events, episodes, { data: feedback }] = await Promise.all([
    count("profiles"),
    count("events"),
    count("episodes"),
    supabase
      .from("feedback")
      .select("id, rating, message, created_at, profiles(display_name, email), events(title)")
      .order("created_at", { ascending: false })
      .limit(50)
      .returns<FeedbackRow[]>(),
  ]);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Admin</h1>
      <div className="grid">
        <div className="card"><h2>{members}</h2><span className="muted">members</span></div>
        <div className="card"><h2>{events}</h2><span className="muted">watch nights</span></div>
        <div className="card"><h2>{episodes}</h2><span className="muted">episodes</span></div>
      </div>
      <section className="card">
        <h2>Recent feedback</h2>
        {feedback?.length ? (
          <table>
            <thead><tr><th>When</th><th>From</th><th>Night</th><th>Rating</th><th>Message</th></tr></thead>
            <tbody>
              {feedback.map((f) => (
                <tr key={f.id}>
                  <td>{formatDateTime(f.created_at)}</td>
                  <td>{f.profiles?.display_name || f.profiles?.email}</td>
                  <td>{f.events?.title ?? "—"}</td>
                  <td>{f.rating ? "★".repeat(f.rating) : "—"}</td>
                  <td style={{ whiteSpace: "pre-wrap" }}>{f.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">No feedback yet.</p>
        )}
      </section>
    </div>
  );
}

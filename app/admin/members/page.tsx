import { requireAdmin } from "@/lib/auth";
import { getStandings } from "@/lib/data";
import { formatShortDate } from "@/lib/format";
import type { Attendance, Profile } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { SubmitButton } from "@/components/Buttons";
import { setAdmin, setPhotoApproved } from "../actions";

export default async function AdminMembers() {
  const { supabase, user } = await requireAdmin();
  const [{ data: members }, { data: attendance }, standings] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at").returns<Profile[]>(),
    supabase.from("attendance").select("*").returns<Attendance[]>(),
    getStandings(supabase),
  ]);
  const pending = (members ?? []).filter((m) => m.avatar_url && !m.photo_approved);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Members ({members?.length ?? 0})</h1>
      {pending.length > 0 && (
        <section className="card card-gold stack">
          <h2>Photos awaiting approval ({pending.length})</h2>
          <p className="muted small" style={{ margin: 0 }}>Approved photos float around the public homepage (no names shown).</p>
          {pending.map((m) => (
            <div key={m.id} className="row between">
              <span className="row"><Avatar name={m.display_name || m.email} url={m.avatar_url} size={64} /> {m.display_name || m.email}</span>
              <form action={setPhotoApproved}>
                <input type="hidden" name="user_id" value={m.id} />
                <input type="hidden" name="approved" value="true" />
                <SubmitButton>Approve</SubmitButton>
              </form>
            </div>
          ))}
        </section>
      )}
      <div className="card" style={{ overflowX: "auto" }}>
        <table>
          <thead>
            <tr><th>Member</th><th>Email</th><th>Joined</th><th>Balance</th><th>Going / attended</th><th>Photo</th><th>Role</th></tr>
          </thead>
          <tbody>
            {(members ?? []).map((m) => {
              const mine = (attendance ?? []).filter((a) => a.user_id === m.id);
              const s = standings.find((r) => r.user_id === m.id);
              return (
                <tr key={m.id}>
                  <td><span className="row" style={{ flexWrap: "nowrap" }}><Avatar name={m.display_name || m.email} url={m.avatar_url} size={32} />{m.display_name || "—"}</span></td>
                  <td>{m.email}</td>
                  <td>{formatShortDate(m.created_at)}</td>
                  <td>{s ? `${s.balance.toLocaleString("en-US")} (#${s.rank})` : "—"}</td>
                  <td>{mine.filter((a) => a.rsvp === "going").length} / {mine.filter((a) => a.attended).length}</td>
                  <td>
                    {m.avatar_url ? (
                      <form action={setPhotoApproved}>
                        <input type="hidden" name="user_id" value={m.id} />
                        <input type="hidden" name="approved" value={String(!m.photo_approved)} />
                        <SubmitButton className={m.photo_approved ? "secondary" : ""}>{m.photo_approved ? "Hide from homepage" : "Approve"}</SubmitButton>
                      </form>
                    ) : <span className="muted">none</span>}
                  </td>
                  <td>
                    <div className="row">
                      {m.is_admin && <span className="badge admin">Admin</span>}
                      {m.id !== user.id && (
                        <form action={setAdmin}>
                          <input type="hidden" name="user_id" value={m.id} />
                          <input type="hidden" name="make_admin" value={String(!m.is_admin)} />
                          <SubmitButton className={m.is_admin ? "danger" : "secondary"} confirm={m.is_admin ? "Remove admin access?" : "Give this member full admin access?"}>
                            {m.is_admin ? "Remove admin" : "Make admin"}
                          </SubmitButton>
                        </form>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

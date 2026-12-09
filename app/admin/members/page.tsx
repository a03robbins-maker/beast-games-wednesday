import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import type { Attendance, Profile } from "@/lib/types";
import { setAdmin } from "../actions";

export default async function AdminMembers() {
  const { supabase, user } = await requireAdmin();
  const [{ data: members }, { data: attendance }] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at").returns<Profile[]>(),
    supabase.from("attendance").select("*").returns<Attendance[]>(),
  ]);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Members ({members?.length ?? 0})</h1>
      <div className="card" style={{ overflowX: "auto" }}>
        <table>
          <thead>
            <tr><th>Name</th><th>Email</th><th>Joined</th><th>RSVP&apos;d going</th><th>Attended</th><th>Role</th></tr>
          </thead>
          <tbody>
            {(members ?? []).map((m) => {
              const mine = (attendance ?? []).filter((a) => a.user_id === m.id);
              return (
                <tr key={m.id}>
                  <td>{m.display_name || "—"}</td>
                  <td>{m.email}</td>
                  <td>{formatDateTime(m.created_at)}</td>
                  <td>{mine.filter((a) => a.rsvp === "going").length}</td>
                  <td>{mine.filter((a) => a.attended).length}</td>
                  <td>
                    <div className="row">
                      {m.is_admin && <span className="badge admin">Admin</span>}
                      {m.id !== user.id && (
                        <form action={setAdmin}>
                          <input type="hidden" name="user_id" value={m.id} />
                          <input type="hidden" name="make_admin" value={String(!m.is_admin)} />
                          <button type="submit" className={m.is_admin ? "danger" : "secondary"}>
                            {m.is_admin ? "Remove admin" : "Make admin"}
                          </button>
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

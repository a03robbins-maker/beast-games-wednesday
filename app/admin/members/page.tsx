import { requireAdmin } from "@/lib/auth";
import { getStandings } from "@/lib/data";
import { formatShortDate } from "@/lib/format";
import type { Attendance, Profile } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { SubmitButton } from "@/components/Buttons";
import { deleteMemberForever, setAdmin, setMemberRemoved, setPhotoApproved } from "../actions";

export default async function AdminMembers({ searchParams }: { searchParams: Promise<{ note?: string }> }) {
  const { note } = await searchParams;
  const { supabase, user } = await requireAdmin();
  const [{ data: members }, { data: attendance }, standings] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at").returns<Profile[]>(),
    supabase.from("attendance").select("*").returns<Attendance[]>(),
    getStandings(supabase),
  ]);
  const pending = (members ?? []).filter((m) => m.avatar_url && !m.photo_approved && !m.removed_at);
  const active = (members ?? []).filter((m) => !m.removed_at);
  const removed = (members ?? []).filter((m) => m.removed_at);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Members ({active.length})</h1>
      {note === "signin" && (
        <p className="banner">They&apos;re hidden and can&apos;t bet, but Supabase didn&apos;t allow blocking their sign-in. Use &ldquo;Delete forever&rdquo; if they must be locked out completely.</p>
      )}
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
        <table className="sticky-first">
          <thead>
            <tr><th>Member</th><th>Email</th><th>Joined</th><th>Balance</th><th>Going / attended</th><th>Photo</th><th>Role</th><th>Account</th></tr>
          </thead>
          <tbody>
            {active.map((m) => {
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
                  <td>
                    {m.id !== user.id && !m.is_admin ? (
                      <form action={setMemberRemoved}>
                        <input type="hidden" name="user_id" value={m.id} />
                        <input type="hidden" name="removed" value="true" />
                        <SubmitButton className="danger" confirm={`Remove ${m.display_name || m.email}? They disappear from the site and can't bet or sign in. Their past results stay. You can restore them later.`}>
                          Remove
                        </SubmitButton>
                      </form>
                    ) : <span className="muted small">{m.id === user.id ? "you" : "admin"}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {removed.length > 0 && (
        <section className="card stack">
          <h2>Removed members ({removed.length})</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Hidden from everyone and blocked from betting. &ldquo;Delete forever&rdquo; erases the account and all of its bets, BeastPay and jackpot ticket. It can&apos;t be undone.
          </p>
          {removed.map((m) => (
            <div key={m.id} className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
              <span className="row" style={{ flexWrap: "nowrap" }}>
                <Avatar name={m.display_name || m.email} url={m.avatar_url} size={32} />
                <span>{m.display_name || "—"} <span className="small muted">{m.email} · removed {formatShortDate(m.removed_at!)}</span></span>
              </span>
              <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <form action={setMemberRemoved}>
                  <input type="hidden" name="user_id" value={m.id} />
                  <input type="hidden" name="removed" value="false" />
                  <SubmitButton className="secondary">Restore</SubmitButton>
                </form>
                <form action={deleteMemberForever} className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                  <input type="hidden" name="user_id" value={m.id} />
                  <input name="confirm" placeholder="type DELETE" aria-label="Type DELETE to confirm" style={{ width: 120 }} autoComplete="off" />
                  <SubmitButton className="danger" confirm={`Delete ${m.display_name || m.email} forever? This erases everything they did and can't be undone.`}>
                    Delete forever
                  </SubmitButton>
                </form>
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

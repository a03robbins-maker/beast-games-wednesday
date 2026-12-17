import { requireAdmin } from "@/lib/auth";
import { flag } from "@/lib/economy";
import type { Contestant } from "@/lib/types";
import { SubmitButton } from "@/components/Buttons";
import { PhotoUpload } from "@/components/PhotoUpload";
import { saveContestantPhoto } from "../actions";
import { deleteContestant, importContestants, importNamesFromTracker, importPlayerNames, saveContestant } from "../economy-actions";

export default async function AdminContestants() {
  const { supabase } = await requireAdmin();
  const [{ data: cs }, { data: tickets }] = await Promise.all([
    supabase.from("contestants").select("*").order("number", { nullsFirst: false }).order("name").returns<Contestant[]>(),
    supabase.from("jackpot_tickets").select("contestant_id").returns<{ contestant_id: string }[]>(),
  ]);
  const contestants = cs ?? [];
  const active = contestants.filter((c) => c.status !== "eliminated").length;
  const missing = contestants.filter((c) => !c.player_name);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Contestants ({active} active / {contestants.length})</h1>
      <p className="muted small" style={{ margin: 0 }}>
        Eliminations are entered on the Results page and published only when you approve them. Never mark someone out just because
        they disappeared from a source.
      </p>

      <section className="card stack">
        <h2>Bulk import or update</h2>
        <p className="small muted" style={{ margin: 0 }}>
          One per line: <code>number, name, country, CC</code> (commas or tabs; only the name is required). Copy a table from a
          contestant list and paste it here. Existing contestants are matched by number or name and updated.
        </p>
        <form action={importContestants} className="stack">
          <textarea name="list" className="mono" rows={8} required placeholder={"1, Marcus Bell, United States, US\n2, Priya Shah, India, IN"} />
          <label>Source<input name="source" placeholder="e.g. openthreadnews.com contestants list, Dec 10" /></label>
          <div><SubmitButton pending="Importing…">Import</SubmitButton></div>
        </form>
      </section>

      <section className="card stack">
        <h2>Player names ({contestants.length - missing.length}/{contestants.length})</h2>
        <p className="small muted" style={{ margin: 0 }}>
          One per line: <code>Country | Player name</code>. Matched by country. Only the name is saved (numbers, IDs and results are never
          touched) and marked <span className="badge">unverified</span> until you edit it yourself. Leave out anyone you don&apos;t know.
        </p>
        <form action={importNamesFromTracker} className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <SubmitButton pending="Reading the tracker…">🔎 Fill names from the tracker</SubmitButton>
          <span className="small muted">Names only, never who&apos;s still in. Names you typed yourself are kept.</span>
        </form>
        <form action={importPlayerNames} className="stack">
          <textarea name="names" className="mono" rows={6} required placeholder={"Malta | Jane Doe\nUnited States | John Smith"} />
          <div><SubmitButton pending="Saving…">Save player names</SubmitButton></div>
        </form>
        {missing.length > 0 && (
          <details>
            <summary className="small muted">Still missing ({missing.length})</summary>
            <p className="small" style={{ margin: "6px 0 0" }}>{missing.map((c) => c.country || c.name).join(", ")}</p>
          </details>
        )}
      </section>

      <section className="card stack">
        <h2>Add one</h2>
        <form action={saveContestant} className="row" style={{ flexWrap: "wrap" }}>
          <label style={{ width: 90 }}>No.<input name="number" type="number" min={1} max={9999} /></label>
          <label style={{ flex: 1, minWidth: 160 }}>Name<input name="name" required maxLength={80} /></label>
          <label style={{ width: 140 }}>Country<input name="country" maxLength={60} /></label>
          <label style={{ width: 70 }}>CC<input name="country_code" maxLength={2} /></label>
          <SubmitButton pending="Adding…">Add</SubmitButton>
        </form>
      </section>

      <table className="admin-table">
        <thead><tr><th>#</th><th>Name</th><th>Status</th><th>Tickets</th><th /></tr></thead>
        <tbody>
          {contestants.map((c) => (
            <tr key={c.id}>
              <td className="nowrap">{c.number ?? "—"}</td>
              <td>
                {flag(c.country_code)} <strong>{c.name}</strong>
                {c.player_name && <div className="small player-name">{c.player_name}{c.name_source === "unverified" && <> <span className="badge">unverified</span></>}</div>}
                <div className="small muted">{[c.country !== c.name ? c.country : null, c.source].filter(Boolean).join(" · ")}</div>
              </td>
              <td className="nowrap">{c.status === "eliminated" ? `Out (ep ${c.eliminated_episode ?? "?"})` : c.status === "winner" ? "👑 Winner" : "Active"}</td>
              <td>{(tickets ?? []).filter((t) => t.contestant_id === c.id).length}</td>
              <td>
                <details>
                  <summary className="small muted">Edit</summary>
                  <form action={saveContestant} className="stack" style={{ marginTop: 8, minWidth: 220 }}>
                    <input type="hidden" name="id" value={c.id} />
                    <label>No.<input name="number" type="number" min={1} max={9999} defaultValue={c.number ?? ""} /></label>
                    <label>Name<input name="name" defaultValue={c.name} required maxLength={80} /></label>
                    <label>Country<input name="country" defaultValue={c.country ?? ""} maxLength={60} /></label>
                    <label>CC<input name="country_code" defaultValue={c.country_code ?? ""} maxLength={2} /></label>
                    <label>Player name<input name="player_name" defaultValue={c.player_name ?? ""} maxLength={80} /></label>
                    <SubmitButton className="secondary">Save</SubmitButton>
                  </form>
                  <PhotoUpload folder="contestants" save={saveContestantPhoto.bind(null, c.id)} label={c.photo_url ? "Replace photo" : "Add photo"} />
                  <form action={deleteContestant} style={{ marginTop: 8 }}>
                    <input type="hidden" name="id" value={c.id} />
                    <SubmitButton className="danger" confirm={`Delete ${c.name}?`}>Delete</SubmitButton>
                  </form>
                </details>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

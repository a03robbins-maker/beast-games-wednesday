import { requireAdmin } from "@/lib/auth";
import type { Contestant } from "@/lib/types";
import { SubmitButton } from "@/components/Buttons";
import { PhotoUpload } from "@/components/PhotoUpload";
import { deleteContestant, saveContestant, saveContestantPhoto, setEliminated } from "../actions";

export default async function AdminContestants() {
  const { supabase } = await requireAdmin();
  const [{ data: cs }, { data: picks }] = await Promise.all([
    supabase.from("contestants").select("*").order("number").returns<Contestant[]>(),
    supabase.from("champion_picks").select("contestant_id").returns<{ contestant_id: string }[]>(),
  ]);
  const contestants = cs ?? [];
  const nextNumber = Math.max(0, ...contestants.map((c) => c.number)) + 1;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Contestants ({contestants.length})</h1>
      <p className="muted" style={{ margin: 0 }}>
        Use your own photos (not official promo images). Eliminating someone stamps them ELIMINATED everywhere.
      </p>
      <section className="card">
        <h2>Add a contestant</h2>
        <form action={saveContestant} className="row">
          <label style={{ width: 110 }}>Number<input name="number" type="number" min={1} max={9999} defaultValue={nextNumber} required /></label>
          <label style={{ flex: 1, minWidth: 180 }}>Name<input name="name" required maxLength={80} /></label>
          <SubmitButton pending="Adding…">Add</SubmitButton>
        </form>
      </section>
      <div className="grid">
        {contestants.map((c) => (
          <div key={c.id} className="card stack">
            <div className="row">
              <span className="avatar" style={{ width: 64, height: 64, display: "grid", placeItems: "center", overflow: "hidden", borderRadius: 12 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.photo_url ? <img src={c.photo_url} alt="" width={64} height={64} style={{ objectFit: "cover" }} /> : <strong>#{c.number}</strong>}
              </span>
              <div>
                <strong>#{c.number} {c.name}</strong>
                <div className="small muted">{(picks ?? []).filter((p) => p.contestant_id === c.id).length} champion picks</div>
                {c.eliminated && <span className="badge bad">Eliminated</span>}
              </div>
            </div>
            <PhotoUpload folder="contestants" save={saveContestantPhoto.bind(null, c.id)} label={c.photo_url ? "Replace photo" : "Add photo"} />
            <form action={setEliminated}>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="eliminated" value={String(!c.eliminated)} />
              <SubmitButton className={c.eliminated ? "secondary full" : "danger full"} confirm={c.eliminated ? undefined : `Mark #${c.number} ${c.name} as eliminated?`}>
                {c.eliminated ? "Undo elimination" : "Mark eliminated"}
              </SubmitButton>
            </form>
            <details>
              <summary className="small muted">Edit or delete</summary>
              <form action={saveContestant} className="stack" style={{ marginTop: 8 }}>
                <input type="hidden" name="id" value={c.id} />
                <label>Number<input name="number" type="number" min={1} max={9999} defaultValue={c.number} required /></label>
                <label>Name<input name="name" defaultValue={c.name} required maxLength={80} /></label>
                <SubmitButton className="secondary">Save</SubmitButton>
              </form>
              <form action={deleteContestant} style={{ marginTop: 8 }}>
                <input type="hidden" name="id" value={c.id} />
                <SubmitButton className="danger" confirm={`Delete #${c.number} ${c.name}?`}>Delete</SubmitButton>
              </form>
            </details>
          </div>
        ))}
      </div>
    </div>
  );
}

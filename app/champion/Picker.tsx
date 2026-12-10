"use client";

import { useMemo, useState } from "react";
import { SubmitButton } from "@/components/Buttons";
import type { Contestant } from "@/lib/types";
import { pickChampion } from "./actions";
import { ContestantFace } from "./ContestantCard";

export function Picker({ contestants, mine }: { contestants: Contestant[]; mine: string | null }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(mine);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, "");
    return q ? contestants.filter((c) => c.name.toLowerCase().includes(q) || String(c.number).startsWith(q)) : contestants;
  }, [query, contestants]);
  const pick = contestants.find((c) => c.id === selected);

  return (
    <div className="stack" style={{ gap: 14 }}>
      <input type="search" placeholder="Search by name or number…" value={query} onChange={(e) => setQuery(e.target.value)}
        aria-label="Search contestants" />
      <div className="contestants">
        {shown.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`contestant ${selected === c.id ? "selected" : ""} ${mine === c.id ? "mine" : ""} ${c.eliminated ? "out" : ""}`}
            aria-pressed={selected === c.id}
            disabled={c.eliminated}
            onClick={() => setSelected(c.id)}
          >
            <ContestantFace c={c} />
            <span>{c.name}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="muted center">No contestant matches “{query}”.</p>}
      {pick && pick.id !== mine && (
        <form action={pickChampion} className="sticky-confirm">
          <input type="hidden" name="contestant_id" value={pick.id} />
          <span><span className="muted small">Your champion:</span><br /><strong>#{pick.number} {pick.name}</strong></span>
          <SubmitButton className="btn-gold" pending="Registering…">{mine ? "Switch pick" : "Confirm"}</SubmitButton>
        </form>
      )}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { SubmitButton } from "@/components/Buttons";
import { ContestantFace, contestantLabel } from "@/components/ContestantFace";
import type { Contestant } from "@/lib/types";
import { lockTicket } from "./actions";

export function Picker({ contestants, jackpot, title }: { contestants: Contestant[]; jackpot: number; title: string }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, "");
    return q
      ? contestants.filter((c) => c.name.toLowerCase().includes(q) || (c.player_name ?? "").toLowerCase().includes(q) || String(c.number ?? "").startsWith(q) || (c.country ?? "").toLowerCase().includes(q))
      : contestants;
  }, [query, contestants]);
  const pick = contestants.find((c) => c.id === selected);
  const amount = jackpot.toLocaleString("en-US");

  return (
    <div className="stack" style={{ gap: 14 }}>
      <input type="search" placeholder="Search by name, number or country…" value={query} onChange={(e) => setQuery(e.target.value)}
        aria-label="Search contestants" />
      <div className="contestants">
        {shown.map((c) => (
          <button key={c.id} type="button" className={`contestant ${selected === c.id ? "selected" : ""}`}
            aria-pressed={selected === c.id} onClick={() => setSelected(c.id)}>
            <ContestantFace c={c} />
            <span>{c.name}</span>
            {c.country && c.country !== c.name && <span className="small muted">{c.country}</span>}
            {c.player_name && <span className="player-name">{c.player_name}</span>}
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="muted center">No contestant matches “{query}”.</p>}
      {pick && (
        <form action={lockTicket} className="sticky-confirm">
          <input type="hidden" name="contestant_id" value={pick.id} />
          <span>
            <span className="muted small">{amount} BB on</span>
            <br />
            <strong>{contestantLabel(pick)}</strong>
          </span>
          <SubmitButton className="btn-gold" pending="Locking…"
            confirm={`Lock in ${pick.name} for ${amount} BB (${title})?\n\nOne pick. One fortune. No second chances. This can never be changed, even if they are eliminated.`}>
            🔒 Lock it in
          </SubmitButton>
        </form>
      )}
    </div>
  );
}

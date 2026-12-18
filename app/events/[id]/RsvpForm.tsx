"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/Buttons";
import { RSVP_LABELS, type RsvpChoice } from "@/lib/season";
import { setRsvp } from "./actions";

const ICONS: Record<RsvpChoice, string> = { going: "🔥", maybe: "🤔", not_going: "😢" };

export function RsvpForm({
  eventId,
  rsvp,
  bringing,
  snack,
}: {
  eventId: string;
  rsvp: RsvpChoice | null;
  bringing: "yes" | "no" | null;
  snack: string | null;
}) {
  const [choice, setChoice] = useState<RsvpChoice | null>(rsvp);
  const [bring, setBring] = useState<"yes" | "no">(bringing ?? "no");

  return (
    <form action={setRsvp} className="stack">
      <input type="hidden" name="event_id" value={eventId} />
      <input type="hidden" name="rsvp" value={choice ?? ""} />
      <input type="hidden" name="bringing" value={bring} />
      <div className="rsvp-buttons" role="group" aria-label="Are you coming?">
        {(Object.keys(RSVP_LABELS) as RsvpChoice[]).map((r) => (
          <button key={r} type="button" aria-pressed={choice === r} onClick={() => setChoice(r)}>
            <span aria-hidden="true">{ICONS[r]}</span>
            {RSVP_LABELS[r]}
          </button>
        ))}
      </div>

      {choice && choice !== "not_going" && (
        <div className="stack" style={{ gap: 8 }}>
          <strong>Are you bringing anything?</strong>
          <div className="row" role="group" aria-label="Bringing anything?">
            <button type="button" className="secondary" aria-pressed={bring === "yes"} onClick={() => setBring("yes")}>🍕 Yes</button>
            <button type="button" className="secondary" aria-pressed={bring === "no"} onClick={() => setBring("no")}>Not this time</button>
          </div>
          {bring === "yes" && (
            <label>
              What are you bringing?
              <input name="snack" defaultValue={snack ?? ""} maxLength={80} required placeholder="Chips, queso, a suspicious casserole…" />
            </label>
          )}
        </div>
      )}

      <SubmitButton disabled={!choice} pending="Notifying the committee…" className="full" done="✓ Saved" doneKey="rsvp">
        {rsvp ? "Update my RSVP" : "Lock it in"}
      </SubmitButton>
    </form>
  );
}

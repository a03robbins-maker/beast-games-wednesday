"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import type { Rsvp } from "@/lib/types";

const RSVPS: Rsvp[] = ["going", "maybe", "not_going"];

export async function setRsvp(eventId: string, rsvp: Rsvp) {
  if (!RSVPS.includes(rsvp)) throw new Error("Invalid RSVP");
  const { supabase, user } = await requireUser(`/events/${eventId}`);

  // user_id always comes from the session, never from the client.
  const { data: existing } = await supabase
    .from("attendance")
    .select("event_id")
    .eq("event_id", eventId)
    .eq("user_id", user.id)
    .maybeSingle();

  const { error } = existing
    ? await supabase
        .from("attendance")
        .update({ rsvp, updated_at: new Date().toISOString() })
        .eq("event_id", eventId)
        .eq("user_id", user.id)
    : await supabase.from("attendance").insert({ event_id: eventId, user_id: user.id, rsvp });

  if (error) throw new Error(error.message);
  revalidatePath(`/events/${eventId}`);
  revalidatePath("/");
}

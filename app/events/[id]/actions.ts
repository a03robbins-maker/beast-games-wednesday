"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import type { Rsvp } from "@/lib/types";

const RSVPS: Rsvp[] = ["going", "maybe", "not_going"];

function back(eventId: string, q: string): never {
  redirect(`/events/${eventId}?${q}`);
}

export async function setRsvp(formData: FormData) {
  const eventId = String(formData.get("event_id") ?? "");
  const rsvp = String(formData.get("rsvp") ?? "") as Rsvp;
  if (!RSVPS.includes(rsvp)) back(eventId, "err=Pick%20Absolutely%2C%20Maybe%20or%20Can't%20make%20it.");
  const { supabase, user } = await requireUser(`/events/${eventId}`);

  const bringingYes = rsvp !== "not_going" && formData.get("bringing") === "yes";
  const snack = bringingYes ? String(formData.get("snack") ?? "").trim().slice(0, 80) : "";
  if (bringingYes && !snack) back(eventId, "err=Tell%20us%20what%20you're%20bringing.");
  const fields = {
    rsvp,
    bringing: rsvp === "not_going" ? null : bringingYes ? "yes" : "no",
    snack: snack || null,
    updated_at: new Date().toISOString(),
  };

  // user_id always comes from the session, never from the form.
  const { data: existing } = await supabase
    .from("attendance").select("event_id").eq("event_id", eventId).eq("user_id", user.id).maybeSingle();
  const { error } = existing
    ? await supabase.from("attendance").update(fields).eq("event_id", eventId).eq("user_id", user.id)
    : await supabase.from("attendance").insert({ event_id: eventId, user_id: user.id, ...fields });
  if (error) back(eventId, `err=${encodeURIComponent(error.message)}`);

  revalidatePath(`/events/${eventId}`);
  revalidatePath("/");
  back(eventId, `toast=${snack ? "snacks" : rsvp}`);
}

export async function toggleVolunteer(formData: FormData) {
  const eventId = String(formData.get("event_id") ?? "");
  const { supabase, user } = await requireUser(`/events/${eventId}`);
  const on = formData.get("on") === "true";
  const { error } = on
    ? await supabase.from("host_volunteers").insert({ event_id: eventId, user_id: user.id })
    : await supabase.from("host_volunteers").delete().eq("event_id", eventId).eq("user_id", user.id);
  if (error && error.code !== "23505") back(eventId, `err=${encodeURIComponent(error.message)}`);
  revalidatePath(`/events/${eventId}`);
  back(eventId, `toast=${on ? "volunteered" : "unvolunteered"}`);
}

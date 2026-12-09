"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { fromLocalInput } from "@/lib/format";

// Every action re-checks admin status: server actions are public endpoints,
// and a layout check does not protect them. RLS in the database backs this up.

function text(formData: FormData, key: string) {
  const v = String(formData.get(key) ?? "").trim();
  return v || null;
}

function refresh() {
  revalidatePath("/", "layout");
}

// ── Events ───────────────────────────────────────────────────
export async function saveEvent(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = text(formData, "id");
  const title = text(formData, "title");
  const startsAt = text(formData, "starts_at");
  if (!title || !startsAt) throw new Error("Title and start time are required.");

  const row = {
    title,
    starts_at: fromLocalInput(startsAt),
    location: text(formData, "location"),
    notes: text(formData, "notes"),
  };
  const { error } = id
    ? await supabase.from("events").update(row).eq("id", id)
    : await supabase.from("events").insert(row);
  if (error) throw new Error(error.message);
  refresh();
}

export async function deleteEvent(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("events").delete().eq("id", String(formData.get("id")));
  if (error) throw new Error(error.message);
  refresh();
}

// ── Episodes ─────────────────────────────────────────────────
export async function saveEpisode(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = text(formData, "id");
  const number = Number(formData.get("number"));
  const title = text(formData, "title");
  if (!Number.isInteger(number) || number < 1 || !title) {
    throw new Error("Episode number and title are required.");
  }
  const row = {
    number,
    title,
    description: text(formData, "description"),
    event_id: text(formData, "event_id"),
  };
  const { error } = id
    ? await supabase.from("episodes").update(row).eq("id", id)
    : await supabase.from("episodes").insert(row);
  if (error) throw new Error(error.message);
  refresh();
}

export async function deleteEpisode(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("episodes").delete().eq("id", String(formData.get("id")));
  if (error) throw new Error(error.message);
  refresh();
}

// ── Members ──────────────────────────────────────────────────
export async function setAdmin(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("set_admin", {
    target: String(formData.get("user_id")),
    make_admin: formData.get("make_admin") === "true",
  });
  if (error) throw new Error(error.message);
  refresh();
}

// ── Attendance ───────────────────────────────────────────────
export async function setAttended(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("set_attended", {
    p_event: String(formData.get("event_id")),
    p_user: String(formData.get("user_id")),
    p_attended: formData.get("attended") === "true",
  });
  if (error) throw new Error(error.message);
  refresh();
}

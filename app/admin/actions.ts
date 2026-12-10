"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { fromLocalInput } from "@/lib/format";

// Every action re-checks admin status: server actions are public endpoints,
// and a layout check does not protect them. RLS and the database functions
// back this up (money only moves inside SECURITY DEFINER functions).

function text(formData: FormData, key: string) {
  const v = String(formData.get(key) ?? "").trim();
  return v || null;
}

/** Refresh every page, then return to the admin page with a message. */
function done(path: string, error?: { message: string } | null, toast = "saved"): never {
  revalidatePath("/", "layout");
  redirect(error ? `${path}?err=${encodeURIComponent(error.message.slice(0, 160))}` : `${path}?toast=${toast}`);
}

// ── Watch parties ────────────────────────────────────────────
export async function saveEvent(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = text(formData, "id");
  const title = text(formData, "title");
  const startsAt = text(formData, "starts_at");
  if (!title || !startsAt) done("/admin/events", { message: "Title and start time are required." });

  const row = {
    title,
    starts_at: fromLocalInput(startsAt),
    location: text(formData, "location"),
    notes: text(formData, "notes"),
    host_id: text(formData, "host_id"),
    host_name: text(formData, "host_name"),
  };
  const res = id
    ? await supabase.from("events").update(row).eq("id", id).select("id").single()
    : await supabase.from("events").insert(row).select("id").single();
  if (res.error) done("/admin/events", res.error);

  const { error } = await supabase
    .from("event_private")
    .upsert({ event_id: res.data.id, address: text(formData, "address"), updated_at: new Date().toISOString() });
  done("/admin/events", error);
}

export async function deleteEvent(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("events").delete().eq("id", String(formData.get("id")));
  done("/admin/events", error);
}

// ── Episodes ─────────────────────────────────────────────────
export async function saveEpisode(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = text(formData, "id");
  const number = Number(formData.get("number"));
  const title = text(formData, "title");
  if (!Number.isInteger(number) || number < 1 || !title) {
    done("/admin/episodes", { message: "Episode number and title are required." });
  }
  const row = { number, title, description: text(formData, "description"), event_id: text(formData, "event_id") };
  const { error } = id
    ? await supabase.from("episodes").update(row).eq("id", id)
    : await supabase.from("episodes").insert(row);
  done("/admin/episodes", error);
}

export async function deleteEpisode(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("episodes").delete().eq("id", String(formData.get("id")));
  done("/admin/episodes", error);
}

// ── Members ──────────────────────────────────────────────────
export async function setAdmin(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("set_admin", {
    target: String(formData.get("user_id")),
    make_admin: formData.get("make_admin") === "true",
  });
  done("/admin/members", error);
}

export async function setPhotoApproved(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("set_photo_approved", {
    p_user: String(formData.get("user_id")),
    p_approved: formData.get("approved") === "true",
  });
  done("/admin/members", error);
}

// ── Attendance ───────────────────────────────────────────────
export async function setAttended(formData: FormData) {
  const { supabase } = await requireAdmin();
  const eventId = String(formData.get("event_id"));
  const { error } = await supabase.rpc("set_attended", {
    p_event: eventId,
    p_user: String(formData.get("user_id")),
    p_attended: formData.get("attended") === "true",
  });
  revalidatePath("/", "layout");
  redirect(error ? `/admin/attendance?event=${eventId}&err=${encodeURIComponent(error.message)}` : `/admin/attendance?event=${eventId}`);
}

// ── Contestants ──────────────────────────────────────────────
export async function saveContestant(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = text(formData, "id");
  const number = Number(formData.get("number"));
  const name = text(formData, "name");
  if (!Number.isInteger(number) || number < 1 || !name) done("/admin/contestants", { message: "Number and name are required." });
  const row = { number, name };
  const { error } = id
    ? await supabase.from("contestants").update(row).eq("id", id)
    : await supabase.from("contestants").insert(row);
  done("/admin/contestants", error);
}

export async function setEliminated(formData: FormData) {
  const { supabase } = await requireAdmin();
  const out = formData.get("eliminated") === "true";
  const { error } = await supabase
    .from("contestants")
    .update({ eliminated: out, eliminated_at: out ? new Date().toISOString() : null })
    .eq("id", String(formData.get("id")));
  done("/admin/contestants", error);
}

export async function deleteContestant(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("contestants").delete().eq("id", String(formData.get("id")));
  done("/admin/contestants", error && { message: error.code === "23503" ? "Someone picked this contestant, so it can't be deleted. Mark them eliminated instead." : error.message });
}

export async function saveContestantPhoto(id: string, url: string) {
  const { supabase } = await requireAdmin();
  const prefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/photos/contestants/`;
  if (typeof url !== "string" || !url.startsWith(prefix)) throw new Error("Invalid photo.");
  const { error } = await supabase.from("contestants").update({ photo_url: url }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}

// ── Predictions ──────────────────────────────────────────────
function parseOptions(raw: string | null) {
  return (raw ?? "").split("\n").map((o) => o.trim().slice(0, 80)).filter(Boolean);
}

export async function saveQuestion(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = text(formData, "id");
  const prompt = text(formData, "prompt");
  const options = parseOptions(text(formData, "options"));
  const locksAt = text(formData, "locks_at");
  if (!prompt || !locksAt) done("/admin/questions", { message: "Question and deadline are required." });
  if (options.length < 2 || options.length > 6) done("/admin/questions", { message: "Give 2 to 6 answers, one per line." });
  const row = { prompt, options, locks_at: fromLocalInput(locksAt), event_id: text(formData, "event_id") };
  const { error } = id
    ? await supabase.from("questions").update(row).eq("id", id)
    : await supabase.from("questions").insert(row);
  done("/admin/questions", error);
}

export async function deleteQuestion(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("questions").delete().eq("id", String(formData.get("id")));
  done("/admin/questions", error && { message: error.code === "23503" ? "People have bet on this. Void it instead." : error.message });
}

export async function resolveQuestion(formData: FormData) {
  const { supabase } = await requireAdmin();
  const answer = String(formData.get("correct") ?? "");
  if (answer === "") done("/admin/questions", { message: "Choose the correct answer (or Void)." });
  const { error } = await supabase.rpc("resolve_question", {
    p_question: String(formData.get("id")),
    p_correct: answer === "void" ? null : Number(answer),
  });
  done("/admin/questions", error, "marketsClosed");
}

// ── Bank ─────────────────────────────────────────────────────
export async function adjustBalance(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("admin_adjust", {
    p_user: String(formData.get("user_id")),
    p_amount: Math.trunc(Number(formData.get("amount"))),
    p_note: String(formData.get("note") ?? ""),
  });
  done("/admin/bank", error);
}

// ── Announcements ────────────────────────────────────────────
export async function addAnnouncement(formData: FormData) {
  const { supabase, user } = await requireAdmin();
  const body = text(formData, "body");
  if (!body) done("/admin/announcements", { message: "Write something first." });
  const { error } = await supabase.from("announcements").insert({ body: body.slice(0, 200), created_by: user.id });
  done("/admin/announcements", error);
}

export async function deleteAnnouncement(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("announcements").delete().eq("id", String(formData.get("id")));
  done("/admin/announcements", error);
}

// ── Season ───────────────────────────────────────────────────
export async function saveSettings(formData: FormData) {
  const { supabase } = await requireAdmin();
  const locks = text(formData, "champion_locks_at");
  if (!locks) done("/admin/season", { message: "Set the champion deadline." });
  const { error } = await supabase
    .from("season_settings")
    .update({ champion_locks_at: fromLocalInput(locks), trailer_url: text(formData, "trailer_url"), updated_at: new Date().toISOString() })
    .eq("id", 1);
  done("/admin/season", error);
}

export async function declareChampion(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("declare_champion", { p_contestant: String(formData.get("contestant_id") ?? "") });
  done("/admin/season", error, "champion");
}

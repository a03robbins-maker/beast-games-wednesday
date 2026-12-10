"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";

export async function saveName(formData: FormData) {
  const { supabase, user } = await requireUser("/account");
  const displayName = String(formData.get("display_name") ?? "").trim().slice(0, 60);
  const { error } = await supabase.from("profiles").update({ display_name: displayName || null }).eq("id", user.id);
  if (error) redirect(`/account?err=${encodeURIComponent(error.message)}`);
  revalidatePath("/", "layout");
  redirect(formData.get("welcome") ? "/?toast=joined" : "/account?toast=saved");
}

/** Saves a photo the browser already uploaded to the member's own folder. */
export async function saveAvatar(url: string) {
  const { supabase, user } = await requireUser("/account");
  const prefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/photos/avatars/${user.id}/`;
  if (typeof url !== "string" || !url.startsWith(prefix) || url.length > 400) throw new Error("Invalid photo.");
  const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", user.id);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}

export async function removeAvatar() {
  const { supabase, user } = await requireUser("/account");
  await supabase.from("profiles").update({ avatar_url: null }).eq("id", user.id);
  revalidatePath("/", "layout");
  redirect("/account?toast=saved");
}

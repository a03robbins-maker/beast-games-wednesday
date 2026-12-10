"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { errorText } from "@/lib/data";

export async function pickChampion(formData: FormData) {
  const { supabase } = await requireUser("/champion");
  const { error } = await supabase.rpc("pick_champion", { p_contestant: String(formData.get("contestant_id") ?? "") });
  revalidatePath("/champion");
  revalidatePath("/");
  if (error) redirect(`/champion?err=${encodeURIComponent(errorText(error))}`);
  redirect("/champion?toast=champion");
}

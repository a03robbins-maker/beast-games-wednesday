"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser, safeNext } from "@/lib/auth";

/** "I've watched": lower the spoiler shield for one settled round. */
export async function revealRound(formData: FormData) {
  const { supabase } = await requireUser();
  const next = safeNext(formData.get("next"));
  const { error } = await supabase.from("spoiler_reveals")
    .upsert({ round_id: String(formData.get("round_id")) }, { onConflict: "user_id,round_id", ignoreDuplicates: true });
  revalidatePath("/", "layout");
  const sep = next.includes("?") ? "&" : "?";
  redirect(error ? `${next}${sep}err=${encodeURIComponent(error.message.slice(0, 160))}` : `${next}${sep}toast=watched`);
}

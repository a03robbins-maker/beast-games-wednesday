"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { errorText } from "@/lib/data";

// The database picks the tier in force right now and refuses a second ticket.
export async function lockTicket(formData: FormData) {
  const { supabase } = await requireUser("/jackpot");
  const { error } = await supabase.rpc("lock_jackpot_ticket", { p_contestant: String(formData.get("contestant_id") ?? "") });
  revalidatePath("/jackpot");
  revalidatePath("/");
  if (error) redirect(`/jackpot?err=${encodeURIComponent(errorText(error))}`);
  redirect("/jackpot?toast=ticket");
}

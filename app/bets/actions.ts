"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { errorText } from "@/lib/data";

// Balances never change here: the database function checks the deadline,
// the wager and the available balance under a row lock.

export async function placeBet(formData: FormData) {
  const { supabase } = await requireUser("/bets");
  const q = String(formData.get("question_id") ?? "");
  const { error } = await supabase.rpc("place_prediction", {
    p_question: q,
    p_option: Number(formData.get("option")),
    p_wager: Number(formData.get("wager")),
  });
  revalidatePath("/bets");
  revalidatePath("/");
  if (error) redirect(`/bets?err=${encodeURIComponent(errorText(error))}#q-${q}`);
  redirect(`/bets?toast=prediction#q-${q}`);
}

export async function withdrawBet(formData: FormData) {
  const { supabase } = await requireUser("/bets");
  const q = String(formData.get("question_id") ?? "");
  const { error } = await supabase.rpc("withdraw_prediction", { p_question: q });
  revalidatePath("/bets");
  if (error) redirect(`/bets?err=${encodeURIComponent(errorText(error))}#q-${q}`);
  redirect(`/bets?toast=withdrawn#q-${q}`);
}

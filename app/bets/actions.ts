"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { errorText } from "@/lib/data";

// Balances never change here: the database checks the window, the limits,
// the allowance and the available balance under a row lock.

function back(error: { message?: string } | null, toast: string, hash = "") {
  revalidatePath("/bets");
  revalidatePath("/");
  if (error) redirect(`/bets?err=${encodeURIComponent(errorText(error))}${hash}`);
  redirect(`/bets?toast=${toast}${hash}`);
}

export async function placeBet(formData: FormData) {
  const { supabase } = await requireUser("/bets");
  const q = String(formData.get("question_id") ?? "");
  const { error } = await supabase.rpc("place_prediction", {
    p_question: q,
    p_option: Number(formData.get("option")),
    p_wager: Number(formData.get("wager")),
    p_no_spoilers: formData.get("no_spoilers") === "yes",
  });
  back(error, "prediction", `#q-${q}`);
}

export async function withdrawBet(formData: FormData) {
  const { supabase } = await requireUser("/bets");
  const q = String(formData.get("question_id") ?? "");
  const { error } = await supabase.rpc("withdraw_prediction", { p_question: q });
  back(error, "withdrawn", `#q-${q}`);
}

export async function placeSurvival(formData: FormData) {
  const { supabase } = await requireUser("/bets");
  const { error } = await supabase.rpc("place_survival_bet", {
    p_round: String(formData.get("round_id") ?? ""),
    p_contestant: String(formData.get("contestant_id") ?? ""),
    p_wager: Number(formData.get("wager")),
    p_no_spoilers: formData.get("no_spoilers") === "yes",
  });
  back(error, "survival", "#survival");
}

export async function cancelSurvival(formData: FormData) {
  const { supabase } = await requireUser("/bets");
  const { error } = await supabase.rpc("cancel_survival_bet", {
    p_round: String(formData.get("round_id") ?? ""),
    p_contestant: String(formData.get("contestant_id") ?? ""),
  });
  back(error, "cancelled", "#survival");
}

export async function placeGoingHome(formData: FormData) {
  const { supabase } = await requireUser("/bets");
  const { error } = await supabase.rpc("place_going_home", {
    p_round: String(formData.get("round_id") ?? ""),
    p_contestant: String(formData.get("contestant_id") ?? ""),
    p_wager: Number(formData.get("wager")),
    p_no_spoilers: formData.get("no_spoilers") === "yes",
  });
  back(error, "goingHome", "#going-home");
}

export async function cancelGoingHome(formData: FormData) {
  const { supabase } = await requireUser("/bets");
  const { error } = await supabase.rpc("cancel_going_home", {
    p_round: String(formData.get("round_id") ?? ""),
    p_contestant: String(formData.get("contestant_id") ?? ""),
  });
  back(error, "cancelled", "#going-home");
}

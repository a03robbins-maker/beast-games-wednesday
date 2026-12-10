"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { errorText } from "@/lib/data";

// The database enforces the per-round limit and the available balance.
export async function sendBB(formData: FormData) {
  const { supabase } = await requireUser("/leaderboard");
  const to = String(formData.get("to") ?? "");
  const { error } = await supabase.rpc("send_bb", {
    p_to: to,
    p_amount: Number(formData.get("amount")),
    p_memo: String(formData.get("memo") ?? "").slice(0, 80),
  });
  revalidatePath("/leaderboard");
  revalidatePath("/");
  if (error) redirect(`/leaderboard?err=${encodeURIComponent(errorText(error))}#p-${to}`);
  redirect(`/leaderboard?toast=sent#p-${to}`);
}

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { errorText, getWallet } from "@/lib/data";
import { ratingDelta, ratingFor } from "@/lib/economy";

// The database enforces the per-round limit and the available balance.
export async function sendBB(formData: FormData) {
  const { supabase } = await requireUser("/leaderboard");
  const to = String(formData.get("to") ?? "");
  const before = ratingFor((await getWallet(supabase)).balance);
  const { error } = await supabase.rpc("send_bb", {
    p_to: to,
    p_amount: Number(formData.get("amount")),
    p_memo: String(formData.get("memo") ?? "").slice(0, 80),
  });
  revalidatePath("/leaderboard");
  revalidatePath("/");
  if (error) redirect(`/leaderboard?err=${encodeURIComponent(errorText(error))}#p-${to}`);
  // The database posts the feed roast; this shows the sender the same news.
  const after = ratingFor((await getWallet(supabase)).balance);
  if (ratingDelta(before.code, after.code) < 0) redirect(`/leaderboard?toast=creditDrop#p-${to}`);
  redirect(`/leaderboard?toast=sent#p-${to}`);
}

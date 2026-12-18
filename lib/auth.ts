import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

/** The signed-in user and their profile, or nulls when signed out.
 *  getClaims() verifies the session token's signature (locally, against the
 *  project's published keys; it falls back to asking Supabase when it can't),
 *  so it's safe on the server, unlike getSession() alone. cache() makes the
 *  layout and the page share one check per request. */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return { supabase, user: null, profile: null, removed: false };
  const user = { id: claims.sub as string, email: (claims.email as string | undefined) ?? null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<Profile>();

  // A member the Commissioner removed is treated as signed out everywhere.
  if (profile?.removed_at) return { supabase, user: null, profile: null, removed: true };
  return { supabase, user, profile, removed: false };
});

export async function requireUser(next = "/") {
  const ctx = await getCurrentUser();
  if (!ctx.user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return ctx as typeof ctx & { user: NonNullable<typeof ctx.user> };
}

/** Call at the top of every admin page AND every admin server action.
 *  (A layout check alone does not protect server actions.) Row-level security
 *  in the database is the final backstop. */
export async function requireAdmin() {
  const ctx = await requireUser("/admin");
  if (!ctx.profile?.is_admin) redirect("/?error=admins-only");
  return ctx as typeof ctx & { profile: Profile };
}

/** Only allow same-site relative redirects (prevents open redirects). */
export function safeNext(next: unknown, fallback = "/") {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//")
    ? next
    : fallback;
}

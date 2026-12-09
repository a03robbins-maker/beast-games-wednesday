import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth";

/** Magic-link landing page. Handles both link styles Supabase can send:
 *  ?code=… (default PKCE flow) and ?token_hash=…&type=… (custom email template). */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNext(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const supabase = await createClient();
  let error: unknown = null;

  if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  } else if (tokenHash && type) {
    ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type }));
  } else {
    error = new Error("missing code");
  }

  if (error) {
    return NextResponse.redirect(`${origin}/login?error=link`);
  }

  // The database trigger creates the profile on first sign-in. This is a
  // fallback in case the trigger was added after the user already existed.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const { data: existing } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();
    if (!existing) {
      await supabase.from("profiles").insert({
        id: user.id,
        email: user.email ?? "",
        display_name: (user.email ?? "").split("@")[0],
      });
    }
    // First sign-in: send them to pick a display name.
    const isNew = Date.now() - new Date(user.created_at).getTime() < 15 * 60 * 1000;
    if (!existing || (isNew && next === "/")) {
      return NextResponse.redirect(`${origin}/account?welcome=1`);
    }
  }

  return NextResponse.redirect(`${origin}${next}`);
}

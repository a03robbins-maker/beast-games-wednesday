import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";

async function saveName(formData: FormData) {
  "use server";
  const { supabase, user } = await requireUser("/account");
  const displayName = String(formData.get("display_name") ?? "").trim().slice(0, 60);
  await supabase.from("profiles").update({ display_name: displayName || null }).eq("id", user.id);
  revalidatePath("/", "layout");
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  const { welcome } = await searchParams;
  const { user, profile } = await requireUser("/account");

  return (
    <main className="narrow stack">
      <h1>{welcome ? "Welcome!" : "Your account"}</h1>
      {welcome && <p className="muted">Pick the name other members will see on the RSVP list.</p>}
      <form action={saveName} className="card stack">
        <label>
          Display name
          <input name="display_name" defaultValue={profile?.display_name ?? ""} maxLength={60} />
        </label>
        <button type="submit">Save</button>
      </form>
      <p className="muted">
        Signed in as {user.email}
        {profile?.is_admin && <> · <span className="badge admin">Admin</span></>}
      </p>
    </main>
  );
}

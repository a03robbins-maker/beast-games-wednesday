import { requireUser } from "@/lib/auth";
import { getProfiles, getWallet } from "@/lib/data";
import { CreditReport } from "@/components/CreditReport";
import { MESSAGES } from "@/lib/season";
import { Avatar } from "@/components/Avatar";
import { BB } from "@/components/BB";
import { SubmitButton } from "@/components/Buttons";
import { Confetti } from "@/components/Confetti";
import { PhotoUpload } from "@/components/PhotoUpload";
import { removeAvatar, saveAvatar, saveName } from "./actions";

export const metadata = { title: "Your profile" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { welcome } = await searchParams;
  const { supabase, user, profile } = await requireUser("/account");
  const [wallet, profiles] = await Promise.all([getWallet(supabase), getProfiles(supabase)]);
  const mine = profiles.find((p) => p.id === user.id);
  const name = profile?.display_name || user.email?.split("@")[0] || "";

  return (
    <main className="narrow stack" style={{ gap: 18 }}>
      {welcome && <Confetti id="welcome" />}
      <div className="center">
        <p className="kicker">{welcome ? "Contestant registration" : "Your contestant file"}</p>
        <h1>{welcome ? <span className="metal">Welcome</span> : "Your profile"}</h1>
        {welcome && <div className="banner">{MESSAGES.joined} You start with <BB amount={1000} />.</div>}
      </div>

      <section className="card stack center" style={{ justifyItems: "center" }}>
        <Avatar name={name} url={profile?.avatar_url} size={120} />
        <PhotoUpload folder={`avatars/${user.id}`} save={saveAvatar} label={profile?.avatar_url ? "Change photo" : "Add your photo"} />
        {profile?.avatar_url && (
          <p className="small muted" style={{ margin: 0 }}>
            {profile.photo_approved
              ? "Approved: your face is floating around the Arena."
              : "Awaiting approval before it appears on the public homepage."}
          </p>
        )}
        {profile?.avatar_url && (
          <form action={removeAvatar}><button type="submit" className="link">Remove photo</button></form>
        )}
      </section>

      {mine && !welcome && <section className="card"><CreditReport p={mine} /></section>}

      <form action={saveName} className="card stack">
        {welcome && <input type="hidden" name="welcome" value="1" />}
        <label>
          Your arena name (everyone sees this)
          <input name="display_name" defaultValue={profile?.display_name ?? ""} maxLength={60} required />
        </label>
        <SubmitButton pending="Filing paperwork…">{welcome ? "Enter the arena" : "Save"}</SubmitButton>
      </form>

      <section className="card row between">
        <span className="muted">Fortune</span>
        <BB amount={wallet.balance} />
      </section>

      <p className="muted small center">
        Signed in as {user.email}
        {profile?.is_admin && <> · <span className="badge admin">Admin</span></>}
      </p>
      <form action="/auth/signout" method="post" className="center">
        <button type="submit" className="secondary">Sign out</button>
      </form>
    </main>
  );
}

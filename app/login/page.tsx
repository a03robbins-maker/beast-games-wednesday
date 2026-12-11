import { redirect } from "next/navigation";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Enter the Arena" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const { user, removed } = await getCurrentUser();
  if (user) redirect(safeNext(next));

  return (
    <main className="narrow stack" style={{ gap: 18, paddingTop: 40 }}>
      <div className="center">
        <p className="kicker">Contestant check-in</p>
        <h1><span className="metal">Enter the Arena</span></h1>
        <p className="muted">No password. We email you a one-time code. Your 1,000 Beast Bucks are waiting.</p>
      </div>
      {removed && <p className="banner bad">This account has been removed by the Commissioner.</p>}
      {error && <p className="banner bad">That sign-in link didn&apos;t work or has expired. Request a new one.</p>}
      <LoginForm next={safeNext(next)} />
    </main>
  );
}

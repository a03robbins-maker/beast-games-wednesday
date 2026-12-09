import { redirect } from "next/navigation";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const { user } = await getCurrentUser();
  if (user) redirect(safeNext(next));

  return (
    <main className="narrow">
      <h1>Sign in</h1>
      <p className="muted">No password needed. We&apos;ll email you a one-time link.</p>
      {error && <p className="error">That sign-in link didn&apos;t work or has expired. Request a new one.</p>}
      <LoginForm next={safeNext(next)} />
    </main>
  );
}

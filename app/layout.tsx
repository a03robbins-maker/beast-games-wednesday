import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Beast Games Wednesday", template: "%s · Beast Games Wednesday" },
  description: "Beast Games Season 3 watch nights, every Wednesday Dec 16 – Jan 13.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await getCurrentUser();

  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <Link href="/" className="brand">
            Beast Games <span>Wednesday</span>
          </Link>
          <nav>
            {profile?.is_admin && <Link href="/admin">Admin</Link>}
            {user ? (
              <>
                <Link href="/account">{profile?.display_name || user.email}</Link>
                <form action="/auth/signout" method="post">
                  <button type="submit" className="link">Sign out</button>
                </form>
              </>
            ) : (
              <Link href="/login">Sign in</Link>
            )}
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}

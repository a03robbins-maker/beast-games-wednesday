import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import "@fontsource/anton/latin-400.css";
import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { getSpoilerShield } from "@/lib/data";
import { SpoilerShield } from "./_spoiler/SpoilerShield";
import { Avatar } from "@/components/Avatar";
import { BottomNav } from "@/components/BottomNav";
import { SoundToggle } from "@/components/SoundToggle";
import { Toast } from "@/components/Toast";
import { Welcome } from "@/components/Welcome";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Beast Games Wednesday", template: "%s · Beast Games Wednesday" },
  description: "Five Wednesdays. One champion. Zero financial consequences.",
  appleWebApp: { capable: true, title: "Beast Games", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#07070b", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, profile } = await getCurrentUser();
  // Pages that never show results stay reachable behind the spoiler shield.
  const path = (await headers()).get("x-pathname") ?? "/";
  const safe = /^\/(rules|events?|login|auth|admin|api)(\/|$)/.test(path);
  const shield = user && !safe ? await getSpoilerShield(supabase, user, profile) : null;
  const name = profile?.display_name || user?.email?.split("@")[0] || "";

  return (
    <html lang="en">
      <body className={user ? "signed-in" : ""}>
        <header className="site-header">
          <Link href="/" className="brand">
            Beast Games <span>Wednesday</span>
          </Link>
          <nav aria-label="Account">
            {user && (
              <span className="desk-only row" style={{ gap: 14, marginRight: 6 }}>
                <Link href="/jackpot">Mega Jackpot</Link>
                <Link href="/bets">Place your bets</Link>
                <Link href="/leaderboard">Leaderboard</Link>
                <Link href="/journal">Journal</Link>
                <Link href="/event">Next event</Link>
              </span>
            )}
            {profile?.is_admin && (
              <Link href="/admin" className="icon-btn" title="Control Room" aria-label="Control Room">🎛️</Link>
            )}
            <Link href="/rules" className="icon-btn" title="How it works" aria-label="How it works">?</Link>
            <SoundToggle />
            {user ? (
              <Link href="/account" className="header-avatar" aria-label="Your profile" title="Your profile">
                <Avatar name={name} url={profile?.avatar_url} size={40} />
              </Link>
            ) : (
              <Link href="/login" className="btn" style={{ minHeight: 44, padding: "8px 14px" }}>Enter</Link>
            )}
          </nav>
        </header>
        <Suspense>
          <Toast />
        </Suspense>
        {shield ? <SpoilerShield round={shield.round} next={path} /> : children}
        {user && <BottomNav />}
        {user && !profile?.is_admin && !shield && <Welcome name={name} />}
      </body>
    </html>
  );
}

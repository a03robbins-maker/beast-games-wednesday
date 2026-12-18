"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Home", icon: "🏟️" },
  { href: "/jackpot", label: "Jackpot", icon: "💰" },
  { href: "/bets", label: "Bets", icon: "💸" },
  { href: "/leaderboard", label: "Ranks", icon: "🏆" },
  { href: "/journal", label: "Journal", icon: "📰" },
  { href: "/event", label: "Party", icon: "🍿" },
];

export function BottomNav() {
  const path = usePathname();
  return (
    <nav className="bottom-nav" aria-label="Main">
      {TABS.map((t) => {
        const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} prefetch className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
            <span aria-hidden="true">{t.icon}</span>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

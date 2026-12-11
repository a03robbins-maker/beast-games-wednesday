"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const LINKS = [
  ["/admin", "Overview"], ["/admin/rounds", "Betting rounds"], ["/admin/results", "Results"],
  ["/admin/journal", "Journal"], ["/admin/events", "Watch parties"], ["/admin/attendance", "RSVPs & snacks"],
  ["/admin/contestants", "Contestants"], ["/admin/questions", "Prop bets"], ["/admin/season", "Season & jackpot"],
  ["/admin/members", "Members"], ["/admin/bank", "Bank"], ["/admin/announcements", "Announcements"],
  ["/admin/episodes", "Episodes"], ["/admin/backup", "Backup"],
] as const;

export function AdminNav() {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // On phones the strip scrolls sideways: bring the current page into view.
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);
  return (
    <nav className="admin-nav" aria-label="Control Room" ref={nav}>
      {LINKS.map(([href, label]) => {
        const on = href === "/admin" ? path === href : path === href || path.startsWith(href + "/");
        return <Link key={href} href={href} aria-current={on ? "page" : undefined}>{label}</Link>;
      })}
    </nav>
  );
}

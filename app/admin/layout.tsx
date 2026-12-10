import Link from "next/link";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "Control Room" };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <main>
      <p className="kicker">🎛️ Control Room</p>
      <nav className="admin-nav" aria-label="Control Room">
        <Link href="/admin">Overview</Link>
        <Link href="/admin/rounds">Betting rounds</Link>
        <Link href="/admin/results">Results</Link>
        <Link href="/admin/journal">Journal</Link>
        <Link href="/admin/events">Watch parties</Link>
        <Link href="/admin/attendance">RSVPs &amp; snacks</Link>
        <Link href="/admin/contestants">Contestants</Link>
        <Link href="/admin/questions">Prop bets</Link>
        <Link href="/admin/season">Season &amp; jackpot</Link>
        <Link href="/admin/members">Members</Link>
        <Link href="/admin/bank">Bank</Link>
        <Link href="/admin/announcements">Announcements</Link>
        <Link href="/admin/episodes">Episodes</Link>
      </nav>
      {children}
    </main>
  );
}

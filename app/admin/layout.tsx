import Link from "next/link";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "Admin" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <main>
      <nav className="admin-nav">
        <Link href="/admin">Overview</Link>
        <Link href="/admin/events">Watch nights</Link>
        <Link href="/admin/episodes">Episodes</Link>
        <Link href="/admin/members">Members</Link>
        <Link href="/admin/attendance">Attendance</Link>
      </nav>
      {children}
    </main>
  );
}

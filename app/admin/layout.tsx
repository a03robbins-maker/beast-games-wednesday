import { AdminNav } from "./AdminNav";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "Control Room" };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <main>
      <p className="kicker">🎛️ Control Room</p>
      <AdminNav />
      {children}
    </main>
  );
}

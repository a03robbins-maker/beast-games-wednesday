import { AdminNav } from "./AdminNav";
import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { WatchedThrough } from "./WatchedThrough";

export const metadata = { title: "Control Room" };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { supabase } = await requireAdmin();
  const settings = await getSettings(supabase);
  const published = settings.published_through ?? 0;
  return (
    <main>
      <p className="kicker">🎛️ Control Room</p>
      <WatchedThrough watched={Math.max(settings.watched_through ?? 0, published)} published={published} />
      <AdminNav />
      {children}
    </main>
  );
}

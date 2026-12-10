import { createClient } from "@/lib/supabase/server";
import { buildIcs } from "@/lib/season";
import type { WatchEvent } from "@/lib/types";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: event } = await supabase.from("events").select("*").eq("id", id).maybeSingle<WatchEvent>();
  if (!event) return new Response("Not found", { status: 404 });
  const { origin } = new URL(request.url);
  const ics = buildIcs({
    id: event.id,
    title: event.title,
    startsAt: event.starts_at,
    location: event.location,
    description: "Beast Games Wednesday watch party. RSVP on the site.",
    url: `${origin}/events/${event.id}`,
  });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="beast-games-${event.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics"`,
    },
  });
}

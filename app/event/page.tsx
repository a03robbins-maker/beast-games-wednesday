import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getEvents } from "@/lib/data";
import { pickNextEvent } from "@/lib/season";

export const dynamic = "force-dynamic";

/** "Next Event" always points at the upcoming party (it advances on its own
 *  five hours after each one starts). */
export default async function NextEvent() {
  const events = await getEvents(await createClient());
  const target = pickNextEvent(events) ?? events.at(-1);
  if (!target) redirect("/?err=No%20watch%20parties%20scheduled%20yet.");
  redirect(`/events/${target.id}`);
}

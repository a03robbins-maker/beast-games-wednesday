import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const supabase = await createClient();

  // Who is sending this comes ONLY from the verified session cookie.
  // Any userId in the request body is ignored.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to send feedback." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 2000) {
    return NextResponse.json({ error: "Message must be 1–2000 characters." }, { status: 400 });
  }

  const rating = body.rating == null || body.rating === "" ? null : Number(body.rating);
  if (rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) {
    return NextResponse.json({ error: "Rating must be 1–5." }, { status: 400 });
  }

  const eventId = typeof body.eventId === "string" && UUID.test(body.eventId) ? body.eventId : null;

  const { error } = await supabase.from("feedback").insert({
    user_id: user.id, // from the session, not the body
    event_id: eventId,
    rating,
    message,
  });

  if (error) {
    console.error("feedback insert failed", error);
    return NextResponse.json({ error: "Could not save feedback." }, { status: 500 });
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}

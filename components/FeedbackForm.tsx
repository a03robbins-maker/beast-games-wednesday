"use client";

import { useState } from "react";

export function FeedbackForm({ eventId }: { eventId?: string }) {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setStatus("sending");
    setError("");

    // Note: no userId is sent. The API takes the user from the session cookie.
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId,
        rating: data.get("rating") ? Number(data.get("rating")) : null,
        message: data.get("message"),
      }),
    });

    if (res.ok) {
      form.reset();
      setStatus("sent");
    } else {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Something went wrong.");
      setStatus("error");
    }
  }

  return (
    <form onSubmit={onSubmit} className="stack">
      <label>
        Rating (optional)
        <select name="rating" defaultValue="">
          <option value="">—</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>{"★".repeat(n)}</option>
          ))}
        </select>
      </label>
      <label>
        Message
        <textarea name="message" required maxLength={2000} placeholder="How was the watch night? Snack requests?" />
      </label>
      <div className="row">
        <button type="submit" disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : "Send feedback"}
        </button>
        {status === "sent" && <p className="ok">Thanks! Feedback sent.</p>}
        {status === "error" && <p className="error">{error}</p>}
      </div>
    </form>
  );
}

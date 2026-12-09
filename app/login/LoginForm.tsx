"use client";

import { useActionState } from "react";
import { sendMagicLink, type LoginState } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendMagicLink, {});

  if (state.sent) {
    return (
      <div className="card">
        <h2>Check your email</h2>
        <p>
          We sent a sign-in link to <strong>{state.sent}</strong>. Open it in this same browser to
          finish signing in.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="card stack">
      <input type="hidden" name="next" value={next} />
      <label>
        Email
        <input type="email" name="email" required autoComplete="email" placeholder="you@example.com" />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
      {state.error && <p className="error">{state.error}</p>}
    </form>
  );
}

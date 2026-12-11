"use client";

import { useActionState } from "react";
import { sendMagicLink, verifyCode, type CodeState, type LoginState } from "./actions";

function CodeForm({ email, next }: { email: string; next: string }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(verifyCode, {});
  return (
    <form action={action} className="card card-gold stack center">
      <div style={{ fontSize: "3rem" }} aria-hidden="true">📬</div>
      <h2>Check your email</h2>
      <p style={{ margin: 0 }}>
        We sent a sign-in code to <strong>{email}</strong>. Type it here to sign in on this device.
      </p>
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="next" value={next} />
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]*"
        maxLength={12}
        required
        placeholder="123456"
        aria-label="Sign-in code"
        className="mono"
        style={{ fontSize: "1.6rem", textAlign: "center", letterSpacing: "0.3em" }}
      />
      <button type="submit" disabled={pending} className="btn-gold">
        {pending ? "Checking…" : "Sign in"}
      </button>
      {state.error && <p className="error" style={{ margin: 0 }}>{state.error}</p>}
      <p className="small muted" style={{ margin: 0 }}>
        Or tap the link in the email. If it opens inside your email app, use the code instead so you stay signed in here.
      </p>
      <p className="small" style={{ margin: 0 }}>
        Nothing after a couple of minutes? Check spam, or{" "}
        <a href={`/login?next=${encodeURIComponent(next)}`}>fix a typo in your email</a>.
      </p>
    </form>
  );
}

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendMagicLink, {});

  if (state.sent) return <CodeForm email={state.sent} next={next} />;

  return (
    <form action={action} className="card stack">
      <input type="hidden" name="next" value={next} />
      <label>
        Email
        <input type="email" name="email" required autoComplete="email" placeholder="you@example.com" />
      </label>
      <button type="submit" disabled={pending} className="btn-gold">
        {pending ? "Summoning…" : "Email me my sign-in code"}
      </button>
      {state.error && <p className="error">{state.error}</p>}
    </form>
  );
}

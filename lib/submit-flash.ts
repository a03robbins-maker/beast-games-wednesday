// A submit button "arms" itself when tapped. After the server action
// redirects back, the Toast reports whether it worked, and the armed button
// briefly shows its success label. Lives in module scope, so it survives the
// form being remounted by the redirect.

type Armed = { key: string; at: number };
let armed: Armed | null = null;
let lastOk: number | null = null;
const listeners = new Set<() => void>();
const WINDOW = 20_000;

export function arm(key: string) {
  armed = { key, at: Date.now() };
  lastOk = null;
}

/** Called by the Toast when an action result arrives. */
export function report(ok: boolean) {
  if (!armed) return;
  if (!ok) { armed = null; return; }
  lastOk = Date.now();
  listeners.forEach((f) => f());
}

/** True once per successful submit of the button with this key. */
export function claim(key: string) {
  if (!armed || armed.key !== key || lastOk === null || lastOk - armed.at > WINDOW) return false;
  armed = null;
  lastOk = null;
  return true;
}

export function subscribe(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

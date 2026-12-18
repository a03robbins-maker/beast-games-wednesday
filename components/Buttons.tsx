"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { arm, claim, subscribe } from "@/lib/submit-flash";

/** Submit button that disables itself while the action runs. With `done` and
 *  `doneKey`, it shows `done` for a moment once the action has succeeded. */
export function SubmitButton({
  children,
  pending: pendingText = "Working…",
  confirm,
  className,
  done,
  doneKey,
  onClick,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pending?: string; confirm?: string; done?: string; doneKey?: string }) {
  const { pending } = useFormStatus();
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    if (!doneKey) return;
    const check = () => { if (claim(doneKey)) setFlash(true); };
    check();
    return subscribe(check);
  }, [doneKey]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(false), 1800);
    return () => clearTimeout(t);
  }, [flash]);

  return (
    <button
      type="submit"
      {...rest}
      disabled={pending || flash || rest.disabled}
      className={[className, flash ? "is-done" : ""].filter(Boolean).join(" ") || undefined}
      onClick={(e) => {
        // Let the browser point out what's missing before asking anything.
        if (e.currentTarget.form && !e.currentTarget.form.checkValidity()) return;
        if (confirm && !window.confirm(confirm)) { e.preventDefault(); return; }
        if (doneKey) arm(doneKey);
        onClick?.(e);
      }}
    >
      {flash ? <span className="done-label">{done}</span> : pending ? pendingText : children}
    </button>
  );
}

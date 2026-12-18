"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MESSAGES, isMessageKey } from "@/lib/season";
import { fireConfetti, playCue } from "@/lib/fx";
import { report } from "@/lib/submit-flash";

const CELEBRATE = new Set(["champion", "joined", "firstPlace", "bailout"]);

/** Shows ?toast=<key> (a fixed message) or ?err=<text> after a server action,
 *  then removes them from the address bar. */
export function Toast() {
  const params = useSearchParams();
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);

  useEffect(() => {
    const key = params.get("toast");
    const err = params.get("err");
    if (!key && !err) return;
    if (err) {
      setMsg({ text: err.slice(0, 160), bad: true });
      playCue("lose");
      report(false);
    } else if (isMessageKey(key)) {
      setMsg({ text: MESSAGES[key], bad: false });
      playCue(CELEBRATE.has(key) ? "win" : "tap");
      if (CELEBRATE.has(key)) fireConfetti();
      report(true);
    }
    const url = new URL(location.href);
    url.searchParams.delete("toast");
    url.searchParams.delete("err");
    history.replaceState(history.state, "", url);
    const t = setTimeout(() => setMsg(null), 6000);
    return () => clearTimeout(t);
  }, [params]);

  if (!msg) return null;
  return (
    <div className={`toast ${msg.bad ? "toast-bad" : ""}`} role="status" onClick={() => setMsg(null)}>
      {msg.text}
    </div>
  );
}

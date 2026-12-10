"use client";

import { useEffect } from "react";
import { fireConfetti, playCue } from "@/lib/fx";

/** Fires once per browser session for a given key (e.g. a new #1). */
export function Confetti({ id }: { id: string }) {
  useEffect(() => {
    const key = `bgw-confetti-${id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {}
    fireConfetti();
    playCue("win");
  }, [id]);
  return null;
}

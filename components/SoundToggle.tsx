"use client";

import { useEffect, useState } from "react";
import { playCue, setSound, soundOn } from "@/lib/fx";

export function SoundToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(soundOn()), []);
  return (
    <button
      type="button"
      className="icon-btn"
      aria-pressed={on}
      aria-label={on ? "Mute sound effects" : "Turn on sound effects"}
      title={on ? "Sound on" : "Sound off"}
      onClick={() => {
        setSound(!on);
        setOn(!on);
        if (!on) playCue("win");
      }}
    >
      {on ? "🔊" : "🔇"}
    </button>
  );
}

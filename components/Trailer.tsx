"use client";

import { useState } from "react";

/** Click-to-load trailer: nothing from YouTube loads until it's played. */
export function Trailer({ videoId }: { videoId: string | null }) {
  const [playing, setPlaying] = useState(false);

  if (!videoId) {
    return (
      <div className="trailer trailer-classified">
        <div className="stamp">CLASSIFIED</div>
        <p>The official trailer is being reviewed by our legal department. Check back soon.</p>
      </div>
    );
  }

  return (
    <div className="trailer">
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
          title="Official trailer"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      ) : (
        <button type="button" className="trailer-play" onClick={() => setPlaying(true)}>
          <span className="play-icon" aria-hidden="true">▶</span>
          <span>Play the official trailer</span>
        </button>
      )}
    </div>
  );
}

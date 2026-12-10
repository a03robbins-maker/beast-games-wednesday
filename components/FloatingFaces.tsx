"use client";

import { useEffect, useRef } from "react";

const FALLBACK = ["🏆", "💰", "🪙", "👑", "🎲", "📈", "🍿", "🤡", "💸", "🎉"];

type Body = { x: number; y: number; vx: number; vy: number; r: number; vr: number; size: number };

/** Friends' approved photos bouncing around the arena. Pauses when hidden
 *  or offscreen; holds still for reduced-motion users. */
export function FloatingFaces({ photos }: { photos: string[] }) {
  const box = useRef<HTMLDivElement>(null);
  const els = useRef<(HTMLDivElement | null)[]>([]);
  const mobileCount = 15;
  const desktopCount = 24;
  const items = Array.from({ length: desktopCount }, (_, i) =>
    photos.length ? { src: photos[i % photos.length] } : { emoji: FALLBACK[i % FALLBACK.length] },
  );

  useEffect(() => {
    const root = box.current;
    if (!root) return;
    const count = innerWidth < 700 ? mobileCount : desktopCount;
    const W = () => root.clientWidth;
    const H = () => root.clientHeight;
    const bodies: Body[] = Array.from({ length: count }, (_, i) => {
      const size = (innerWidth < 700 ? 46 : 64) + ((i * 37) % 5) * 8;
      return {
        x: Math.random() * Math.max(1, W() - size),
        y: Math.random() * Math.max(1, H() - size),
        vx: (Math.random() - 0.5) * 1.6,
        vy: (Math.random() - 0.5) * 1.6,
        r: Math.random() * 360,
        vr: (Math.random() - 0.5) * 1.2,
        size,
      };
    });
    els.current.forEach((el, i) => {
      if (!el) return;
      el.style.display = i < count ? "" : "none";
      if (i < count) {
        el.style.width = el.style.height = `${bodies[i].size}px`;
      }
    });

    const paint = () =>
      bodies.forEach((b, i) => {
        const el = els.current[i];
        if (el) el.style.transform = `translate3d(${b.x}px, ${b.y}px, 0) rotate(${b.r}deg)`;
      });

    root.classList.add("ready");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      paint();
      return;
    }

    let raf = 0;
    let visible = true;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(3, (t - last) / 16.7);
      last = t;
      const w = W();
      const h = H();
      for (const b of bodies) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.r += b.vr * dt;
        if (b.x < 0 || b.x > w - b.size) { b.vx *= -1; b.x = Math.min(Math.max(b.x, 0), w - b.size); b.vr *= -1; }
        if (b.y < 0 || b.y > h - b.size) { b.vy *= -1; b.y = Math.min(Math.max(b.y, 0), h - b.size); }
      }
      paint();
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (visible && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      start();
    });
    io.observe(root);
    document.addEventListener("visibilitychange", start);
    start();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", start);
    };
  }, []);

  return (
    <div className="faces" ref={box} aria-hidden="true">
      {items.map((it, i) => (
        <div key={i} className="face" ref={(el) => { els.current[i] = el; }}>
          {"src" in it ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={it.src} alt="" width={64} height={64} loading="lazy" decoding="async" />
          ) : (
            <span>{it.emoji}</span>
          )}
        </div>
      ))}
    </div>
  );
}

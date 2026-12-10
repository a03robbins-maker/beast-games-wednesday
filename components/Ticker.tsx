/** Breaking-news crawl. Pure CSS; holds still for reduced-motion users. */
export function Ticker({ items }: { items: string[] }) {
  if (!items.length) return null;
  const line = items.map((t, i) => (
    <span key={i} className="ticker-item">
      <b>BREAKING</b> {t}
    </span>
  ));
  return (
    <div className="ticker" role="region" aria-label="Breaking news">
      <div className="ticker-track" style={{ animationDuration: `${Math.max(30, items.length * 9)}s` }}>
        <div className="ticker-run">{line}</div>
        <div className="ticker-run" aria-hidden="true">{line}</div>
      </div>
    </div>
  );
}

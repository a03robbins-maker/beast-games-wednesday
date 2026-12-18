/** Shown the moment you tap a link, while the next page loads on the server. */
export default function Loading() {
  return (
    <main className="stack" aria-busy="true" aria-label="Loading" style={{ gap: 16 }}>
      <div className="skel skel-title" />
      <div className="skel skel-line" />
      <div className="skel skel-card" />
      <div className="skel skel-card short" />
    </main>
  );
}

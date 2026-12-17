import { formatLongDate } from "@/lib/format";
import type { Journal } from "@/lib/types";

/** Renders an edition. The body is plain text with "## " section headings;
 *  nothing is rendered as HTML. */
export function JournalArticle({ j }: { j: Journal }) {
  const blocks = j.body.split(/\n{2,}/);
  return (
    <article className="card stack">
      <div className="masthead">
        <p className="kicker" style={{ margin: 0 }}>The Beast Street Journal</p>
        <p className="small muted" style={{ margin: 0 }}>{formatLongDate(j.published_at ?? j.created_at)} · Price: 0 BB</p>
      </div>
      <h1 style={{ margin: 0, lineHeight: 1.1 }}>{j.headline}</h1>
      <div className="journal-body">
        {blocks.map((b, i) =>
          b.startsWith("## ") ? (
            <div key={i}>
              <h3>{b.slice(3).split("\n")[0]}</h3>
              {b.includes("\n") && <p style={{ margin: "0 0 .8em" }}>{b.slice(b.indexOf("\n") + 1)}</p>}
            </div>
          ) : <p key={i} style={{ margin: "0 0 .8em" }}>{b}</p>,
        )}
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        {j.source === "ai" ? "Commentary written by an AI from real game statistics." : "Compiled by the Beast Street Journal newsroom."} Not financial advice. Barely journalism.
      </p>
    </article>
  );
}

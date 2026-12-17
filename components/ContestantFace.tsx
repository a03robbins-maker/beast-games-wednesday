import { flag } from "@/lib/economy";
import type { Contestant } from "@/lib/types";

export function isOut(c: Pick<Contestant, "status" | "eliminated">) {
  return c.status ? c.status === "eliminated" : c.eliminated;
}

export function ContestantFace({ c }: { c: Contestant }) {
  return (
    <>
      <span className="photo">
        {c.photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.photo_url} alt="" loading="lazy" decoding="async" width={240} height={240} />
        ) : (
          <span aria-hidden="true">{flag(c.country_code) || "👤"}</span>
        )}
      </span>
      {c.number !== null && <span className="num">#{c.number}</span>}
      {isOut(c) && <span className="stamp">Eliminated</span>}
      {c.status === "winner" && <span className="stamp win">Champion</span>}
    </>
  );
}

export function contestantLabel(c: Pick<Contestant, "number" | "name" | "country_code">) {
  const f = flag(c.country_code);
  return `${c.number !== null ? `#${c.number} ` : ""}${c.name}${f ? ` ${f}` : ""}`;
}

/** "#12 Malta 🇲🇹 · Joe Bloggs" for one-line text (lists, tables, feed). */
export function contestantLine(c: Pick<Contestant, "number" | "name" | "country_code" | "player_name">) {
  return contestantLabel(c) + (c.player_name ? ` · ${c.player_name}` : "");
}

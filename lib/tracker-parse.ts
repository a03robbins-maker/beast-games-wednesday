// Reads the Open Thread News "Who Is Left" tracker table. Pure functions only
// (unit-tested in tracker-parse.test.ts); fetching lives in lib/tracker.ts.
//
// SPOILERS: parseTracker() drops every elimination after `watchedThrough`
// before returning, so nothing past the episode the group has watched ever
// leaves this file — not as a row, a count or a status.

export type TrackerRow = { nation: string; player: string; outEp: number | null };

const decode = (s: string) =>
  s.replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&#8217;|&rsquo;/g, "’")
    .replace(/&quot;|&#8220;|&#8221;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ").trim();

/** Country names compared loosely: accents, flags, punctuation and "St"/"&" spellings ignored. */
export function normCountry(x: string) {
  return x.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/\bst\.?\s/g, "saint ").replace(/\bthe\b/g, "")
    .replace(/[^a-z]/g, "");
}

const ALIASES: Record<string, string> = {
  usa: "unitedstates", unitedstatesofamerica: "unitedstates", us: "unitedstates",
  uk: "unitedkingdom", greatbritain: "unitedkingdom", chinesetaipei: "taiwan",
  cotedivoire: "ivorycoast", capeverde: "caboverde", czechrepublic: "czechia",
  eastimor: "timorleste", swaziland: "eswatini", burma: "myanmar",
  republicofcongo: "congo", congobrazzaville: "congo", drcongo: "democraticrepublicofcongo",
  congokinshasa: "democraticrepublicofcongo", drc: "democraticrepublicofcongo",
  congodemocraticrepublicof: "democraticrepublicofcongo", congorepublicof: "congo",
  holysee: "vaticancity", vatican: "vaticancity", federatedstatesofmicronesia: "micronesia",
  macedonia: "northmacedonia", turkiye: "turkey", saotomeandprincipe: "saotomeandprincipe",
  korearepublicof: "southkorea", republicofkorea: "southkorea", dprk: "northkorea",
  palestinianterritories: "palestine", statepalestine: "palestine",
  saintvincentgrenadines: "saintvincentandgrenadines", stvincent: "saintvincentandgrenadines",
};
export const countryKey = (x: string) => { const k = normCountry(x); return ALIASES[k] ?? k; };

/** The tracker's table rows, with nothing after `watchedThrough`.
 *  A row whose player went out later than that is returned as still in
 *  (outEp null): exactly what the group knows after watching. */
export function parseTracker(html: string, watchedThrough: number): TrackerRow[] {
  const table = html.match(/<table[\s\S]*?<\/table>/i)?.[0];
  if (!table) throw new Error("The tracker page has no table any more. Its layout may have changed.");
  const rows: TrackerRow[] = [];
  let headers: string[] | null = null;
  for (const tr of table.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = [...tr.matchAll(/<t([dh])[^>]*>([\s\S]*?)<\/t\1>/gi)].map((m) => decode(m[2]));
    if (!headers) { headers = cells.map((c) => c.toLowerCase()); continue; }
    const col = (name: string) => headers!.findIndex((h) => h.startsWith(name));
    const [iNation, iPlayer, iStatus, iEp] = [col("nation"), col("player"), col("status"), col("out ep")];
    if (iNation < 0 || iPlayer < 0) throw new Error("The tracker table's columns changed. Expected Nation and Player.");
    if (cells.length <= Math.max(iNation, iPlayer)) continue;
    const nation = cells[iNation].replace(/\p{Regional_Indicator}/gu, "").trim();
    if (!nation) continue;
    const epText = (iEp >= 0 ? cells[iEp] : "") || (iStatus >= 0 ? cells[iStatus].match(/ep\.?\s*(\d+)/i)?.[1] ?? "" : "");
    const ep = /^\d+$/.test(epText.trim()) ? Number(epText.trim()) : null;
    rows.push({ nation, player: cells[iPlayer], outEp: ep != null && ep >= 1 && ep <= watchedThrough ? ep : null });
  }
  if (!rows.length) throw new Error("Couldn't read any players from the tracker.");
  return rows;
}

export type TrackerCompare = {
  /** Went out in an episode you've watched but haven't published: ready to stage. */
  toStage: { id: string; nation: string; player: string; ep: number }[];
  /** Tracker and the app disagree about an episode you've watched. */
  conflicts: { nation: string; player: string; tracker: string; app: string }[];
  unmatched: string[];
};

type AppContestant = { id: string; name: string; country: string | null; status: string; eliminated_episode: number | null };
type Staged = { contestant_id: string; eliminated_episode: number | null };

/** Compare the (already spoiler-trimmed) tracker with what the app has. */
export function compareTracker(rows: TrackerRow[], cs: AppContestant[], staged: Staged[], noElimEpisodes: number[],
  published: number, watched: number): TrackerCompare {
  const byKey = new Map<string, AppContestant>();
  for (const c of cs) { byKey.set(countryKey(c.name), c); if (c.country) byKey.set(countryKey(c.country), c); }
  const out: TrackerCompare = { toStage: [], conflicts: [], unmatched: [] };
  const ep = (n: number | null) => (n ? `out in Ep ${n}` : "still in");
  for (const r of rows) {
    const c = byKey.get(countryKey(r.nation));
    if (!c) { out.unmatched.push(r.nation); continue; }
    const s = staged.find((x) => x.contestant_id === c.id)?.eliminated_episode ?? null;
    const appEp = c.status === "eliminated" && c.eliminated_episode && c.eliminated_episode <= watched ? c.eliminated_episode : s && s <= watched ? s : null;
    // Your ruling wins: a published episode you marked "no eliminations" is settled.
    if (r.outEp && !appEp && r.outEp <= published && noElimEpisodes.includes(r.outEp)) continue;
    if (r.outEp && !appEp && r.outEp > published && !noElimEpisodes.includes(r.outEp)) {
      out.toStage.push({ id: c.id, nation: r.nation, player: r.player, ep: r.outEp });
    } else if ((r.outEp ?? null) !== appEp) {
      const app = appEp ? `out in Ep ${appEp}` : r.outEp && noElimEpisodes.includes(r.outEp) ? `still in (Ep ${r.outEp} marked "no eliminations")` : "still in";
      out.conflicts.push({ nation: r.nation, player: r.player, tracker: ep(r.outEp), app });
    }
  }
  return out;
}

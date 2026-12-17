/** Marks where an automatic recap starts inside a hand-written edition. */
export const RECAP_MARKER = "\n\n— — —\n📰 AUTO RECAP: ";

/** Append (or refresh) the automatic recap below a hand-written edition,
 *  never touching the hand-written part above the marker. */
export function mergeEdition(manualBody: string, recapHeadline: string, recapBody: string, limit = 20000) {
  const at = manualBody.indexOf(RECAP_MARKER);
  const mine = (at >= 0 ? manualBody.slice(0, at) : manualBody).trimEnd();
  const merged = `${mine}${RECAP_MARKER}${recapHeadline}\n\n${recapBody}`;
  return merged.length > limit ? merged.slice(0, limit) : merged;
}

export const LORE_HEADING = "## 🕵️ Lore Desk";

/** Print the admin's lore word for word as one section, just before the
 *  Outlook (or at the end if there is no Outlook). Empty lore: unchanged. */
export function insertLore(body: string, lore: string, limit = 20000) {
  const text = lore.trim();
  const clean = body.replace(new RegExp(`\\n*${LORE_HEADING}[\\s\\S]*?(?=\\n## |$)`), "").trim();
  if (!text) return clean.slice(0, limit);
  const section = `${LORE_HEADING}\n\n${text}`;
  const at = clean.search(/(^|\n)## Outlook/);
  const out = at < 0 ? `${clean}\n\n${section}` : `${clean.slice(0, at).trimEnd()}\n\n${section}\n\n${clean.slice(at).trimStart()}`;
  return out.slice(0, limit);
}

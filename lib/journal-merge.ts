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

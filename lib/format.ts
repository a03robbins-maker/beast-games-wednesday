/** Every time on the site is shown and entered in US Central Time. */
export const SITE_TZ = "America/Chicago";

function fmt(iso: string | Date, opts: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-US", { timeZone: SITE_TZ, ...opts }).format(new Date(iso));
}

/** "Wed, Dec 16, 2026, 6:00 PM CST" */
export function formatDateTime(iso: string) {
  return fmt(iso, {
    weekday: "short", month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });
}

/** "Wednesday, December 16" */
export function formatLongDate(iso: string) {
  return fmt(iso, { weekday: "long", month: "long", day: "numeric" });
}

/** "Dec 16" */
export function formatShortDate(iso: string) {
  return fmt(iso, { month: "short", day: "numeric" });
}

/** "6:00 PM CT" */
export function formatTime(iso: string) {
  return `${fmt(iso, { hour: "numeric", minute: "2-digit" })} CT`;
}

/** "1,250 BB" */
export function formatBB(n: number) {
  return `${Math.round(n).toLocaleString("en-US")} BB`;
}

/** Value for an <input type="datetime-local"> in Central Time. */
export function toLocalInput(iso: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: SITE_TZ, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Converts "YYYY-MM-DDTHH:mm" entered in Central Time to an ISO (UTC) string. */
export function fromLocalInput(value: string) {
  const asUtc = new Date(`${value}:00Z`);
  const offsetMs = asUtc.getTime() - new Date(toLocalInput(asUtc.toISOString()) + ":00Z").getTime();
  return new Date(asUtc.getTime() + offsetMs).toISOString();
}

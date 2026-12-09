const timeZone = process.env.NEXT_PUBLIC_TIMEZONE || "America/New_York";

export function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}

/** Value for an <input type="datetime-local"> in the app's time zone. */
export function toLocalInput(iso: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Converts "YYYY-MM-DDTHH:mm" entered in the app's time zone to ISO (UTC). */
export function fromLocalInput(value: string) {
  const asUtc = new Date(`${value}:00Z`);
  // Find the zone's offset at that moment, then shift.
  const offsetMs = asUtc.getTime() - new Date(toLocalInput(asUtc.toISOString()) + ":00Z").getTime();
  return new Date(asUtc.getTime() + offsetMs).toISOString();
}

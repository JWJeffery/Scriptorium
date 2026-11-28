// Which time zone to show times in. The browser reports the zone of the device you are using (so it follows
// you when you travel) in a cookie; if there is none, or it is not a real zone, the home zone is used.
// Keep this file to erasable TypeScript (no enums) so the test script can run it directly.

export const TZ_COOKIE = "dashboard_tz";
export const HOME_TIME_ZONE = "America/Los_Angeles";

export function isTimeZone(value: string | undefined | null): value is string {
  if (!value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function homeTimeZone(): string {
  const configured = process.env.DASHBOARD_TIMEZONE;
  return isTimeZone(configured) ? configured : HOME_TIME_ZONE;
}

/** The zone to use: the device's (from the cookie) if valid, otherwise the home zone. */
export function resolveTimeZone(cookieValue: string | undefined | null): string {
  let decoded = cookieValue;
  try { if (cookieValue) decoded = decodeURIComponent(cookieValue); } catch { return homeTimeZone(); } // a malformed cookie must never break the page
  return isTimeZone(decoded) ? decoded : homeTimeZone();
}

/** "MST", "PST", "GMT+1"... for a short label next to the date. */
export function zoneAbbreviation(timeZone: string, at: Date = new Date()): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName");
  return part?.value ?? timeZone;
}

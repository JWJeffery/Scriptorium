// Checks the dashboard's calendar grouping against known events and a fixed clock.
//   node --experimental-strip-types scripts/verify-dashboard-calendar.mjs
import assert from "node:assert/strict";
import { buildCalendar, cleanLocation, dayKey } from "../apps/dashboard/lib/calendar-format.ts";
import { HOME_TIME_ZONE, homeTimeZone, resolveTimeZone, zoneAbbreviation } from "../apps/dashboard/lib/timezone.ts";

const tz = "America/New_York";
// Thursday 26 Nov 2026, 10:00 in New York (15:00 UTC).
const now = Date.parse("2026-11-26T15:00:00Z");

assert.equal(dayKey(Date.parse("2026-11-27T03:30:00Z"), tz), "2026-11-26", "late evening New York is still the 26th there, though already the 27th in UTC");

const events = [
  { id: "a", summary: "Morning prayer", start: { dateTime: "2026-11-26T13:00:00Z" }, end: { dateTime: "2026-11-26T13:30:00Z" } },   // 8:00 today, already over
  { id: "b", summary: "Dentist", start: { dateTime: "2026-11-26T19:30:00Z" }, end: { dateTime: "2026-11-26T20:30:00Z" }, location: "Main St" }, // 2:30 PM today, soon
  { id: "c", summary: "Thanksgiving week", start: { date: "2026-11-26" }, end: { date: "2026-11-29" } }, // all-day, covers 26, 27, 28
  { id: "d", summary: "Vestry meeting", start: { dateTime: "2026-11-27T22:00:00Z" }, end: { dateTime: "2026-11-27T23:00:00Z" } },    // tomorrow 5 PM: inside 24h? 31h away, no
  { id: "e", summary: "Call tomorrow", start: { dateTime: "2026-11-27T14:00:00Z" }, end: { dateTime: "2026-11-27T14:30:00Z" } },     // tomorrow 9 AM, 23h away: heads-up
  { id: "f", summary: "Cancelled thing", status: "cancelled", start: { dateTime: "2026-11-26T20:00:00Z" } },
  { id: "g", summary: "Next month", start: { dateTime: "2026-12-30T15:00:00Z" } },                                                  // outside the 7 days
  { id: "h", summary: "", start: { dateTime: "2026-11-29T15:00:00Z" }, end: { dateTime: "2026-11-29T16:00:00Z" } }                  // untitled, 3 days out
];

const { days, headsUp } = buildCalendar(events, now, tz);

assert.deepEqual(days.map((d) => d.label), ["Today", "Tomorrow", "Saturday, November 28", "Sunday, November 29"], "empty later days are left out; today always shows");
const today = days[0].events;
assert.deepEqual(today.map((e) => e.id), ["c", "a", "b"], "all-day first, then by time; the cancelled event is gone");
assert.equal(today.find((e) => e.id === "a").past, true, "an event that has ended is marked past");
assert.equal(today.find((e) => e.id === "b").past, false);
assert.equal(today.find((e) => e.id === "b").timeLabel, "2:30 PM", "times are shown in the owner's time zone");
assert.equal(today.find((e) => e.id === "c").timeLabel, "All day");
assert.deepEqual(days[1].events.map((e) => e.id), ["c", "e", "d"], "a multi-day all-day event appears on each day it covers");
assert.deepEqual(days[2].events.map((e) => e.id), ["c"]);
assert.equal(days[3].events[0].title, "(No title)");
assert.ok(!days.flatMap((d) => d.events).some((e) => e.id === "g"), "events beyond 7 days are not shown");
assert.deepEqual(headsUp.map((e) => e.id), ["b", "e"], "heads-up = timed events starting in the next 24 hours, soonest first");

// An empty calendar still shows today.
assert.deepEqual(buildCalendar([], now, tz).days.map((d) => [d.label, d.events.length]), [["Today", 0]]);

// Daylight-saving change (clocks go back 1 Nov 2026) must not skip or repeat a day.
const dst = buildCalendar([{ id: "x", summary: "x", start: { dateTime: "2026-11-02T15:00:00Z" } }], Date.parse("2026-10-31T15:00:00Z"), tz);
assert.deepEqual(dst.days.map((d) => d.date), ["2026-10-31", "2026-11-02"]);

// Time zones: the device's zone (from the cookie) wins; anything missing or invalid falls back to the home zone.
delete process.env.DASHBOARD_TIMEZONE;
assert.equal(homeTimeZone(), HOME_TIME_ZONE);
assert.equal(resolveTimeZone("America/Denver"), "America/Denver", "a valid device zone is used");
assert.equal(resolveTimeZone("America%2FDenver"), "America/Denver", "a URL-encoded cookie value is understood");
assert.equal(resolveTimeZone(undefined), HOME_TIME_ZONE, "no cookie: home zone");
for (const bad of ["", "Not/AZone", "x".repeat(200), "../../etc/passwd", "%E0%A4%A"]) {
  assert.doesNotThrow(() => resolveTimeZone(bad), `a bad cookie (${bad.slice(0, 12)}) never crashes the page`);
  assert.equal(resolveTimeZone(bad), HOME_TIME_ZONE, `a bad cookie (${bad.slice(0, 12)}) falls back to the home zone`);
}
process.env.DASHBOARD_TIMEZONE = "America/New_York";
assert.equal(resolveTimeZone(undefined), "America/New_York", "DASHBOARD_TIMEZONE sets the home zone");
process.env.DASHBOARD_TIMEZONE = "garbage";
assert.equal(resolveTimeZone(undefined), HOME_TIME_ZONE, "an invalid DASHBOARD_TIMEZONE falls back safely");
assert.equal(zoneAbbreviation("America/Denver", new Date("2026-11-28T18:00:00Z")), "MST");
assert.equal(zoneAbbreviation("America/Los_Angeles", new Date("2026-11-28T18:00:00Z")), "PST");

// One meeting, two places: 2:30 PM in Oregon is 3:30 PM in Utah, and a late meeting can land on the next day.
const meeting = [{ id: "m", summary: "1:1", start: { dateTime: "2026-11-30T22:30:00Z" }, end: { dateTime: "2026-11-30T23:00:00Z" } }];
const when = Date.parse("2026-11-29T20:00:00Z");
const pacific = buildCalendar(meeting, when, "America/Los_Angeles").days.find((d) => d.events.length);
const mountain = buildCalendar(meeting, when, "America/Denver").days.find((d) => d.events.length);
assert.equal(pacific.events[0].timeLabel, "2:30 PM");
assert.equal(mountain.events[0].timeLabel, "3:30 PM", "the same meeting reads an hour later in Utah");
const late = [{ id: "l", summary: "late", start: { dateTime: "2026-12-01T06:30:00Z" } }]; // 10:30 PM Nov 30 Pacific, 11:30 PM Mountain, 1:30 AM Dec 1 Eastern
assert.equal(buildCalendar(late, when, "America/Los_Angeles").days.find((d) => d.events.length).date, "2026-11-30");
assert.equal(buildCalendar(late, when, "America/New_York").days.find((d) => d.events.length).date, "2026-12-01", "a late meeting lands on the next day for someone further east");

// Places: meeting links (which can carry passcodes) never show; long addresses are shortened.
assert.equal(cleanLocation("https://salkeizsd.zoom.us/j/83620592245?pwd=Q1g4UFhPbGRPdm1xMk9hcjFKanNLQT09"), "Online meeting");
assert.equal(cleanLocation("Microsoft Teams Meeting"), "Microsoft Teams Meeting", "a plain name is kept");
assert.equal(cleanLocation("Room 4, https://zoom.us/j/1?pwd=abc"), "Room 4", "a link next to a real place is dropped, the place kept");
assert.equal(cleanLocation("Join: https://teams.microsoft.com/l/meetup-join/xyz"), "Join", "text around a link is kept without the link");
assert.equal(cleanLocation("zoom.us/j/123"), "Online meeting", "a bare meeting address is recognised too");
assert.equal(cleanLocation("   "), undefined);
assert.equal(cleanLocation(undefined), undefined);
const longPlace = "1107 Douglas Fir Board Room (1260 NW Waterhouse Ave, Beaverton, OR 97006, United States)";
assert.ok(cleanLocation(longPlace).length <= 60 && cleanLocation(longPlace).endsWith("…"), "a long address is shortened");
const withZoom = buildCalendar([{ id: "z", summary: "Safety meeting", location: "https://x.zoom.us/j/1?pwd=SECRET", start: { dateTime: "2026-11-27T22:00:00Z" }, end: { dateTime: "2026-11-27T23:00:00Z" } }], now, tz);
assert.equal(withZoom.days[1].events[0].location, "Online meeting");
assert.ok(!JSON.stringify(withZoom).includes("SECRET"), "the passcode is nowhere in what the page receives");

console.log("Dashboard calendar verified: day grouping in the owner's time zone, all-day and multi-day events, cancelled and out-of-range events dropped, heads-up window, daylight-saving change, device time zone with safe fallback, meeting links hidden.");

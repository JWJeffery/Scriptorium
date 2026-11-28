// Checks the dashboard's email matching: sender parsing, VIP and word rules, encoded subjects, list cleaning.
//   node --experimental-strip-types scripts/verify-dashboard-mail.mjs
import assert from "node:assert/strict";
import { buildImportant, cleanList, decodeMimeWords, matchReasons, parseFrom } from "../apps/dashboard/lib/mail-format.ts";

// --- Sender parsing
assert.deepEqual(parseFrom('"Doe, Jane" <Jane.Doe@School.ORG>'), { name: "Doe, Jane", address: "jane.doe@school.org" });
assert.deepEqual(parseFrom("Jane Doe <jane@x.org>"), { name: "Jane Doe", address: "jane@x.org" });
assert.deepEqual(parseFrom("jane@x.org"), { name: "jane@x.org", address: "jane@x.org" });
assert.deepEqual(parseFrom("<jane@x.org>"), { name: "jane@x.org", address: "jane@x.org" });
assert.deepEqual(parseFrom("Newsletter"), { name: "Newsletter", address: "" });
assert.deepEqual(parseFrom(""), { name: "", address: "" });

// --- Encoded words (some mail systems leave these in names and subjects)
assert.equal(decodeMimeWords("=?UTF-8?B?Q2Fmw6k=?="), "Café");
assert.equal(decodeMimeWords("=?utf-8?q?Caf=C3=A9_au_lait?="), "Café au lait");
assert.equal(decodeMimeWords("=?UTF-8?B?SGVsbG8g?= =?UTF-8?B?V29ybGQ=?="), "Hello World", "adjacent encoded words join without the gap");
assert.equal(decodeMimeWords("=?ISO-8859-1?Q?Andr=E9?= Smith"), "André Smith");
assert.equal(decodeMimeWords("Plain subject"), "Plain subject");
assert.equal(decodeMimeWords("=?nonsense?X?abc?="), "=?nonsense?X?abc?=", "anything it cannot decode is left alone, never thrown on");
assert.deepEqual(parseFrom("=?UTF-8?B?Sm9zw6k=?= <jose@x.org>"), { name: "José", address: "jose@x.org" });

// --- VIP rules: exact address, whole domain (@...), or part of a name
const settings = { vipSenders: ["boss@work.org", "@parish.org", "Bishop"], keywords: ["urgent", "deadline", "RSVP"] };
const reasons = (from, subject = "hello") => matchReasons({ from, subject }, settings);
assert.deepEqual(reasons("Boss <BOSS@work.org>"), ["VIP: boss@work.org"], "exact address, any capitalisation");
assert.deepEqual(reasons("Someone <someone@parish.org>"), ["VIP: @parish.org"], "whole domain");
assert.deepEqual(reasons("x <x@notparish.org>"), [], "a domain entry does not match a look-alike domain");
assert.deepEqual(reasons("x <x@sub.parish.org>"), [], "...or a sub-domain (list it separately if wanted)");
assert.deepEqual(reasons('"The Rt Rev Bishop Lee" <lee@diocese.org>'), ["VIP: Bishop"], "part of a name");
assert.deepEqual(reasons("Bossy <bossy@work.org>"), [], "an exact address must match exactly");
assert.deepEqual(reasons("Random <r@x.org>"), []);

// --- Word rules: whole words only, case-insensitive, subject only
assert.deepEqual(reasons("r <r@x.org>", "URGENT: please read"), ["word: urgent"]);
assert.deepEqual(reasons("r <r@x.org>", "Re: Deadline moved"), ["word: deadline"]);
assert.deepEqual(reasons("r <r@x.org>", "An urgently needed thing"), [], "'urgent' does not match inside 'urgently'");
assert.deepEqual(reasons("r <r@x.org>", "Please RSVP."), ["word: RSVP"]);
assert.deepEqual(reasons("r <r@x.org>", "rsvp"), ["word: RSVP"]);
assert.deepEqual(reasons("r <r@x.org>", "(urgent)"), ["word: urgent"], "punctuation counts as a word edge");
assert.deepEqual(reasons("r <r@x.org>", "=?UTF-8?Q?URGENT_news?="), ["word: urgent"], "an encoded subject is decoded before matching");
assert.deepEqual(reasons("boss@work.org", "Urgent deadline").sort(), ["VIP: boss@work.org", "word: deadline", "word: urgent"].sort(), "several reasons are all reported");
// Special characters in a keyword are taken literally, never as a pattern.
const odd = { vipSenders: [], keywords: ["c++", "(re)", "a.b", ".*"] };
assert.deepEqual(matchReasons({ from: "x", subject: "I like c++ a lot" }, odd), ["word: c++"]);
assert.deepEqual(matchReasons({ from: "x", subject: "axb" }, odd), [], "a dot in a keyword is a dot, not 'any character'");
assert.deepEqual(matchReasons({ from: "x", subject: "anything at all" }, odd), [], "'.*' does not match everything");
assert.deepEqual(matchReasons({ from: "x", subject: "z" }, { vipSenders: ["", "  "], keywords: ["", " "] }), [], "blank entries never match");

// --- Building the list: only flagged mail, newest first, labelled in the owner's zone
const now = Date.parse("2026-11-28T20:00:00Z"); // 1:00 PM in Denver
const mails = [
  { id: "1", mailbox: "Work Gmail", from: "Boss <boss@work.org>", subject: "Quick question", dateMs: Date.parse("2026-11-28T19:30:00Z") },
  { id: "2", mailbox: "Spacemail", from: "News <n@spam.org>", subject: "Sale!", dateMs: Date.parse("2026-11-28T19:45:00Z") },
  { id: "3", mailbox: "Work Gmail", from: "Pat <pat@x.org>", subject: "Deadline tomorrow", dateMs: Date.parse("2026-11-27T17:00:00Z") },
  { id: "4", mailbox: "Spacemail", from: "", subject: "", dateMs: Date.parse("2026-11-28T10:00:00Z") }
];
const list = buildImportant(mails, settings, now, "America/Denver");
assert.deepEqual(list.map((m) => m.id), ["Work Gmail:1", "Work Gmail:3"], "unflagged mail is left out; newest first");
assert.equal(list[0].timeLabel, "12:30 PM", "today shows a time, in the viewer's zone");
assert.equal(list[1].timeLabel, "Nov 27", "an earlier day shows a date");
assert.equal(list[0].fromName, "Boss");
const fallback = buildImportant([{ id: "9", mailbox: "S", from: "", subject: "", dateMs: now }], { vipSenders: [], keywords: [] }, now, "UTC");
assert.deepEqual(fallback, [], "with nothing configured, nothing is flagged");
const many = Array.from({ length: 40 }, (_, i) => ({ id: String(i), mailbox: "S", from: "boss@work.org", subject: "x", dateMs: now - i * 1000 }));
assert.equal(buildImportant(many, settings, now, "UTC").length, 15, "the list is capped");

// --- Cleaning what a person types
assert.deepEqual(cleanList("a@x.org\n b@x.org ,A@X.ORG\n\n  \n@school.org"), ["a@x.org", "b@x.org", "@school.org"], "newlines and commas split; blanks and repeats dropped");
assert.deepEqual(cleanList(["x", 5, null, "y"]), ["x", "y"], "non-text items are ignored");
assert.deepEqual(cleanList(undefined), []);
assert.deepEqual(cleanList({}), []);
assert.equal(cleanList("x".repeat(500))[0].length, 120, "very long entries are cut");
assert.equal(cleanList(Array.from({ length: 300 }, (_, i) => `w${i}`)).length, 100, "the list size is capped");
assert.deepEqual(cleanList("tab\there\u0000x"), ["tab here x"], "control characters become spaces");

console.log("Dashboard mail matching verified: sender parsing, encoded names and subjects, VIP address/domain/name rules, whole-word keywords with special characters taken literally, newest-first capped list in the viewer's time zone, list cleaning.");

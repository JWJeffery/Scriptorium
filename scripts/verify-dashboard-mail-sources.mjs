// Checks the dashboard's Gmail reader against a pretend Gmail server, and the settings storage.
//   node --experimental-strip-types scripts/verify-dashboard-mail-sources.mjs
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { GmailAccessDenied, loadGmailUnread } from "../apps/dashboard/lib/gmail.ts";
import { readMailSettings, writeMailSettings } from "../apps/dashboard/lib/settings.ts";

// ---------- pretend Gmail ----------
const requests = [];
let mode = "ok";
const TOTAL = 20; // more than one batch of 8
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  requests.push({ path: url.pathname, query: url.searchParams, auth: req.headers.authorization });
  const json = (status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  if (mode === "denied") return json(403, { error: "forbidden" });
  if (mode === "broken") return json(500, { error: "boom" });
  if (url.pathname === "/users/me/messages") {
    return json(200, { messages: Array.from({ length: TOTAL }, (_, i) => ({ id: `m${i}` })), resultSizeEstimate: TOTAL });
  }
  if (url.pathname === "/users/me/labels/INBOX") return mode === "no-label" ? json(500, {}) : json(200, { messagesUnread: 137 });
  const match = url.pathname.match(/^\/users\/me\/messages\/(m\d+)$/);
  if (match) {
    const n = Number(match[1].slice(1));
    return json(200, { id: match[1], internalDate: String(Date.parse("2026-11-28T00:00:00Z") + n * 1000), payload: { headers: [{ name: "From", value: `Sender ${n} <s${n}@x.org>` }, { name: "SUBJECT", value: `Subject ${n}` }] } });
  }
  json(404, {});
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
process.env.DASHBOARD_GMAIL_API_BASE = `http://127.0.0.1:${server.address().port}`;

try {
  const { unread, mails } = await loadGmailUnread("TOKEN123", "Work Gmail");
  assert.equal(unread, 137, "the Inbox's own unread counter is used");
  assert.equal(mails.length, TOTAL, "every listed message is read, across several batches");
  assert.deepEqual(mails[3], { id: "m3", mailbox: "Work Gmail", from: "Sender 3 <s3@x.org>", subject: "Subject 3", dateMs: Date.parse("2026-11-28T00:00:03Z") }, "headers are found whatever their capitalisation");
  assert.ok(requests.every((r) => r.auth === "Bearer TOKEN123"), "every request carries the access token");

  // Privacy and permission rules: headers only, no search syntax.
  const getMessage = requests.filter((r) => /^\/users\/me\/messages\/m\d+$/.test(r.path));
  assert.ok(getMessage.length === TOTAL && getMessage.every((r) => r.query.get("format") === "metadata"), "messages are fetched as metadata only, never full or raw");
  assert.ok(getMessage.every((r) => JSON.stringify(r.query.getAll("metadataHeaders").sort()) === JSON.stringify(["From", "Subject"])), "only the From and Subject headers are requested");
  assert.ok(requests.every((r) => !r.query.has("q")), "no search query is sent (the metadata permission forbids it)");
  const list = requests.find((r) => r.path === "/users/me/messages");
  assert.deepEqual(list.query.getAll("labelIds").sort(), ["INBOX", "UNREAD"], "only unread Inbox mail is listed");

  // A failing unread counter does not lose the messages.
  mode = "no-label";
  const fallback = await loadGmailUnread("T", "G");
  assert.equal(fallback.unread, TOTAL, "falls back to the list's own count");
  assert.equal(fallback.mails.length, TOTAL);

  // Refusals and outages are reported as what they are.
  mode = "denied";
  await assert.rejects(loadGmailUnread("T", "G"), GmailAccessDenied, "a 403 is 'access denied', so the card can offer to reconnect");
  mode = "broken";
  await assert.rejects(loadGmailUnread("T", "G"), (error) => error instanceof Error && !(error instanceof GmailAccessDenied), "a 500 is an ordinary failure");
} finally {
  server.close();
}

// ---------- settings storage ----------
process.env.DASHBOARD_DATA_DIR = await mkdtemp(path.join(tmpdir(), "dash-settings-"));
assert.deepEqual(await readMailSettings(), { vipSenders: [], keywords: [] }, "nothing saved yet reads as empty lists");
const saved = await writeMailSettings({ vipSenders: "boss@x.org\n@parish.org\nBOSS@x.org", keywords: ["urgent", "urgent", "", "Deadline"] });
assert.deepEqual(saved, { vipSenders: ["boss@x.org", "@parish.org"], keywords: ["urgent", "Deadline"] }, "saved lists are cleaned");
assert.deepEqual(await readMailSettings(), saved, "and read back the same");
assert.deepEqual(await writeMailSettings({ vipSenders: { evil: true }, keywords: 7 }), { vipSenders: [], keywords: [] }, "junk input becomes empty lists, never an error");
await writeFile(path.join(process.env.DASHBOARD_DATA_DIR, "mail-settings.json"), "{ this is not json");
assert.deepEqual(await readMailSettings(), { vipSenders: [], keywords: [] }, "a corrupt settings file reads as empty, never a crash");
await writeFile(path.join(process.env.DASHBOARD_DATA_DIR, "mail-settings.json"), JSON.stringify({ vipSenders: ["ok@x.org", 5], keywords: "a,b" }));
assert.deepEqual(await readMailSettings(), { vipSenders: ["ok@x.org"], keywords: ["a", "b"] }, "a hand-edited file is cleaned on read");

console.log("Dashboard mail sources verified: Gmail read as headers only (no body, no search syntax), batches, unread counter fallback, access-denied vs outage; settings saved, cleaned, and safe against junk or corruption.");

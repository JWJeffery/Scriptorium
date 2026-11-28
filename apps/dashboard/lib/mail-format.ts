// Decides which unread emails matter, and shapes them for the page. Pure functions (no network, no clock of
// their own) so they can be tested exactly. Only the sender and the subject are ever looked at, never a body.
// Keep this file to erasable TypeScript (no enums) so the test script can run it directly.

export type MailSettings = { vipSenders: string[]; keywords: string[] };

export type RawMail = { id: string; mailbox: string; from: string; subject: string; dateMs: number };

export type MailItem = {
  id: string;
  mailbox: string;
  fromName: string;
  subject: string;
  timeLabel: string;
  reasons: string[]; // why it was flagged, e.g. "VIP: @school.org" or "word: urgent"
};

export const MAX_IMPORTANT = 15;

/** Decodes RFC 2047 "encoded words" (=?UTF-8?B?...?=) that some mail systems leave in subjects and names. */
export function decodeMimeWords(text: string): string {
  return text
    .replace(/(\?=)\s+(=\?)/g, "$1$2") // whitespace between two encoded words is not part of the text
    .replace(/=\?([\w-]+)\?([bBqQ])\?([^?]*)\?=/g, (whole, charset: string, encoding: string, data: string) => {
      try {
        const bytes = encoding.toUpperCase() === "B"
          ? Buffer.from(data, "base64")
          : Buffer.from(data.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16))), "latin1");
        return new TextDecoder(charset.toLowerCase() === "utf8" ? "utf-8" : charset).decode(bytes);
      } catch {
        return whole;
      }
    });
}

/** Splits a From header like `"Jane Doe" <jane@example.org>` into a display name and an address. */
export function parseFrom(raw: string): { name: string; address: string } {
  const text = decodeMimeWords(raw ?? "").trim();
  const angle = text.match(/^(.*?)<([^<>]+)>\s*$/);
  if (angle) {
    const name = angle[1].trim().replace(/^"(.*)"$/, "$1").trim();
    const address = angle[2].trim().toLowerCase();
    return { name: name || address, address };
  }
  return { name: text, address: text.includes("@") ? text.toLowerCase() : "" };
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Why this message counts as important (empty = it does not). Words match whole words, case-insensitively. */
export function matchReasons(mail: Pick<RawMail, "from" | "subject">, settings: MailSettings): string[] {
  const { name, address } = parseFrom(mail.from);
  const lowerName = name.toLowerCase();
  const reasons: string[] = [];

  for (const entry of settings.vipSenders) {
    const vip = entry.trim().toLowerCase();
    if (!vip) continue;
    const hit = vip.startsWith("@") ? address.endsWith(vip) : vip.includes("@") ? address === vip : lowerName.includes(vip) || address.includes(vip);
    if (hit) { reasons.push(`VIP: ${entry.trim()}`); break; }
  }

  const subject = decodeMimeWords(mail.subject ?? "");
  for (const entry of settings.keywords) {
    const word = entry.trim();
    if (!word) continue;
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(word)}([^\\p{L}\\p{N}]|$)`, "iu");
    if (pattern.test(subject)) reasons.push(`word: ${word}`);
  }
  return reasons;
}

function timeLabel(ms: number, nowMs: number, timeZone: string): string {
  const day = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
  if (day(ms) === day(nowMs)) return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(ms));
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" }).format(new Date(ms));
}

/** The flagged messages, newest first, with the reason each was flagged. */
export function buildImportant(mails: RawMail[], settings: MailSettings, nowMs: number, timeZone: string): MailItem[] {
  return mails
    .map((mail) => ({ mail, reasons: matchReasons(mail, settings) }))
    .filter((entry) => entry.reasons.length > 0)
    .sort((a, b) => b.mail.dateMs - a.mail.dateMs)
    .slice(0, MAX_IMPORTANT)
    .map(({ mail, reasons }) => ({
      id: `${mail.mailbox}:${mail.id}`,
      mailbox: mail.mailbox,
      fromName: parseFrom(mail.from).name || "(unknown sender)",
      subject: decodeMimeWords(mail.subject ?? "").trim() || "(no subject)",
      timeLabel: timeLabel(mail.dateMs, nowMs, timeZone),
      reasons
    }));
}

/** Turns what a person typed (one per line, or comma-separated) into a clean list. */
export function cleanList(input: unknown, maxItems = 100, maxLength = 120): string[] {
  const parts = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[\n,]/) : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    if (typeof part !== "string") continue;
    const item = part.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= maxItems) break;
  }
  return out;
}

import { ImapFlow } from "imapflow";
import type { RawMail } from "./mail-format";

// Reads the sender and subject of recent unread Inbox mail from Spacemail over IMAP, read-only: it opens the Inbox
// in read-only mode and asks only for message "envelopes" (sender, subject, date), so nothing is marked as read
// and no message body is downloaded.

const LOOK_AT = 40;
const TIMEOUT_MS = 25000;

export const spacemailConfigured = () => Boolean(process.env.DASHBOARD_SPACEMAIL_USER && process.env.DASHBOARD_SPACEMAIL_PASSWORD);

export async function loadSpacemailUnread(mailbox: string): Promise<{ unread: number; mails: RawMail[] }> {
  const client = new ImapFlow({
    host: process.env.DASHBOARD_SPACEMAIL_HOST || "mail.spacemail.com",
    port: 993,
    secure: true,
    auth: { user: process.env.DASHBOARD_SPACEMAIL_USER ?? "", pass: process.env.DASHBOARD_SPACEMAIL_PASSWORD ?? "" },
    logger: false,
    greetingTimeout: 15000,
    socketTimeout: TIMEOUT_MS
  });
  client.on("error", () => undefined); // errors are reported through the awaited calls below

  const work = (async () => {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const found = await client.search({ seen: false }, { uid: true });
      const uids = Array.isArray(found) ? found : [];
      const recent = uids.slice(-LOOK_AT);
      const mails: RawMail[] = [];
      if (recent.length) {
        for await (const message of client.fetch(recent, { uid: true, envelope: true, internalDate: true }, { uid: true })) {
          const sender = message.envelope?.from?.[0];
          const from = sender ? (sender.name ? `"${sender.name}" <${sender.address ?? ""}>` : (sender.address ?? "")) : "";
          const date = message.envelope?.date ?? (message.internalDate instanceof Date ? message.internalDate : undefined);
          mails.push({ id: String(message.uid), mailbox, from, subject: message.envelope?.subject ?? "", dateMs: date ? date.getTime() : 0 });
        }
      }
      return { unread: uids.length, mails };
    } finally {
      lock.release();
    }
  })();

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Spacemail timed out.")), TIMEOUT_MS + 5000); })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    try { await client.logout(); } catch { client.close(); }
    work.catch(() => undefined); // if we gave up waiting, do not leave an unhandled failure behind
  }
}

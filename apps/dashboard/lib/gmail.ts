import type { RawMail } from "./mail-format";

// Reads the sender and subject of recent unread Inbox mail through Gmail's "metadata" permission, which Google
// documents as headers and labels only: the dashboard never receives a message body or an attachment.
// (That permission does not allow Gmail's search box syntax, so matching is done by the dashboard instead.)

const API = () => process.env.DASHBOARD_GMAIL_API_BASE || "https://gmail.googleapis.com/gmail/v1";
export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.metadata";
const LOOK_AT = 40; // newest unread messages examined
const PARALLEL = 8;

export class GmailAccessDenied extends Error {}

async function get<T>(token: string, pathAndQuery: string): Promise<T> {
  const response = await fetch(`${API()}${pathAndQuery}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (response.status === 401 || response.status === 403) throw new GmailAccessDenied(`Gmail refused (${response.status}).`);
  if (!response.ok) throw new Error(`Gmail answered ${response.status}.`);
  return (await response.json()) as T;
}

type Header = { name?: string; value?: string };

export async function loadGmailUnread(token: string, mailbox: string): Promise<{ unread: number; mails: RawMail[] }> {
  const list = await get<{ messages?: { id: string }[]; resultSizeEstimate?: number }>(
    token,
    `/users/me/messages?labelIds=INBOX&labelIds=UNREAD&maxResults=${LOOK_AT}&fields=messages(id),resultSizeEstimate`
  );
  const ids = (list.messages ?? []).map((m) => m.id);

  // The Inbox's own unread counter, so the card can say "23 unread" even though only 40 are examined.
  let unread = list.resultSizeEstimate ?? ids.length;
  try {
    const label = await get<{ messagesUnread?: number }>(token, "/users/me/labels/INBOX?fields=messagesUnread");
    if (typeof label.messagesUnread === "number") unread = label.messagesUnread;
  } catch (error) {
    if (error instanceof GmailAccessDenied) throw error;
  }

  const mails: RawMail[] = [];
  for (let i = 0; i < ids.length; i += PARALLEL) {
    const batch = await Promise.all(
      ids.slice(i, i + PARALLEL).map(async (id) => {
        const message = await get<{ id: string; internalDate?: string; payload?: { headers?: Header[] } }>(
          token,
          `/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&fields=id,internalDate,payload/headers`
        );
        const header = (name: string) => message.payload?.headers?.find((h) => h.name?.toLowerCase() === name)?.value ?? "";
        return { id: message.id, mailbox, from: header("from"), subject: header("subject"), dateMs: Number(message.internalDate) || 0 } satisfies RawMail;
      })
    );
    mails.push(...batch);
  }
  return { unread, mails };
}

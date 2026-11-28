import { GmailAccessDenied, loadGmailUnread } from "../gmail";
import { accessToken, GMAIL_METADATA_SCOPE, GoogleReconnectNeeded, googleConfigured, grantedScopes } from "../google";
import { buildImportant, type MailItem, type RawMail } from "../mail-format";
import { readMailSettings } from "../settings";
import { loadSpacemailUnread, spacemailConfigured } from "../spacemail";
import type { Widget, WidgetAction } from "./types";

export type EmailAccount = { label: string; state: "ok" | "not-connected" | "error"; unread?: number; message?: string; action?: WidgetAction };
export type EmailData = { accounts: EmailAccount[]; important: MailItem[]; configured: boolean };

const GMAIL_LABEL = "Work Gmail";
const SPACEMAIL_LABEL = "jwjeffery.org (Spacemail)";
const CONNECT: WidgetAction = { label: "Connect Google", href: "/api/google/start" };

type Result = { account: EmailAccount; mails: RawMail[] };

async function gmail(): Promise<Result> {
  const label = GMAIL_LABEL;
  if (!googleConfigured()) return { account: { label, state: "not-connected", message: "Google is not set up on this server yet." }, mails: [] };
  const scopes = await grantedScopes();
  if (!scopes) return { account: { label, state: "not-connected", message: "Connect Google to read your Gmail sender and subject lines (never the message text).", action: CONNECT }, mails: [] };
  if (!scopes.includes(GMAIL_METADATA_SCOPE)) {
    return { account: { label, state: "not-connected", message: "Google is connected for the calendar only. Allow Gmail headers (sender and subject, never the message text).", action: { label: "Allow email access", href: "/api/google/start" } }, mails: [] };
  }
  try {
    const { unread, mails } = await loadGmailUnread(await accessToken(), label);
    return { account: { label, state: "ok", unread }, mails };
  } catch (error) {
    if (error instanceof GoogleReconnectNeeded) return { account: { label, state: "error", message: "Google no longer accepts the saved sign-in.", action: { label: "Reconnect Google", href: "/api/google/start" } }, mails: [] };
    if (error instanceof GmailAccessDenied) return { account: { label, state: "error", message: "Gmail refused access. The Gmail API may be switched off for the project, or your organization may block it.", action: { label: "Reconnect Google", href: "/api/google/start" } }, mails: [] };
    return { account: { label, state: "error", message: "Gmail could not be reached just now. It will retry when you reload." }, mails: [] };
  }
}

async function spacemail(): Promise<Result> {
  const label = SPACEMAIL_LABEL;
  if (!spacemailConfigured()) return { account: { label, state: "not-connected", message: "Spacemail login is not saved on the server yet." }, mails: [] };
  try {
    const { unread, mails } = await loadSpacemailUnread(label);
    return { account: { label, state: "ok", unread }, mails };
  } catch {
    return { account: { label, state: "error", message: "Spacemail could not be reached or refused the login. Check the saved user name and password." }, mails: [] };
  }
}

export const emailWidget: Widget<EmailData> = {
  id: "email",
  title: "Important email",
  load: async ({ timeZone }) => {
    const [settings, results] = await Promise.all([readMailSettings(), Promise.all([gmail(), spacemail()])]);
    const nowMs = Date.now();
    return {
      status: "ready",
      data: {
        accounts: results.map((r) => r.account),
        important: buildImportant(results.flatMap((r) => r.mails), settings, nowMs, timeZone),
        configured: settings.vipSenders.length + settings.keywords.length > 0
      }
    };
  }
};

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { cleanList } from "./mail-format.ts";
import type { MailSettings } from "./mail-format.ts";

// Your VIP senders and alert words. Not secret, so a plain file in the data volume (survives updates).

const file = () => path.join(process.env.DASHBOARD_DATA_DIR || path.join(process.cwd(), ".data"), "mail-settings.json");

export async function readMailSettings(): Promise<MailSettings> {
  try {
    const parsed = JSON.parse(await readFile(file(), "utf8")) as Partial<MailSettings>;
    return { vipSenders: cleanList(parsed.vipSenders), keywords: cleanList(parsed.keywords) };
  } catch {
    return { vipSenders: [], keywords: [] };
  }
}

export async function writeMailSettings(input: { vipSenders?: unknown; keywords?: unknown }): Promise<MailSettings> {
  const settings: MailSettings = { vipSenders: cleanList(input.vipSenders), keywords: cleanList(input.keywords) };
  const target = file();
  await mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify(settings, null, 2));
  await rename(temp, target);
  return settings;
}

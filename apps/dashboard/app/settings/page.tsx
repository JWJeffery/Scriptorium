import { readMailSettings } from "../../lib/settings";
import SettingsForm from "./settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const settings = await readMailSettings();
  return (
    <main>
      <header className="top">
        <div>
          <h1>Email settings</h1>
          <div className="date"><a href="/">← Back to Today</a></div>
        </div>
      </header>
      <section className="card">
        <p className="muted">
          The email card shows unread mail that is <strong>from someone on your list</strong> or has one of your <strong>words in its subject</strong>.
          Only the sender and subject are ever looked at, never the message text.
        </p>
        <SettingsForm vipSenders={settings.vipSenders} keywords={settings.keywords} />
      </section>
    </main>
  );
}

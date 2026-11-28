"use client";

import { useState } from "react";

export default function SettingsForm({ vipSenders, keywords }: { vipSenders: string[]; keywords: string[] }) {
  const [vip, setVip] = useState(vipSenders.join("\n"));
  const [words, setWords] = useState(keywords.join("\n"));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vipSenders: vip, keywords: words }) });
      if (!response.ok) throw new Error();
      const saved = (await response.json()) as { vipSenders: string[]; keywords: string[] };
      setVip(saved.vipSenders.join("\n"));
      setWords(saved.keywords.join("\n"));
      setMessage(`Saved: ${saved.vipSenders.length} sender${saved.vipSenders.length === 1 ? "" : "s"}, ${saved.keywords.length} word${saved.keywords.length === 1 ? "" : "s"}.`);
    } catch {
      setMessage("Could not save. Please try again.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={save}>
      <label className="field">
        <span>People who matter (one per line)</span>
        <textarea value={vip} onChange={(e) => setVip(e.target.value)} placeholder={"boss@example.org\n@parish.org\nBishop"} />
        <span className="muted">An exact address (<code>boss@example.org</code>), everyone at a domain (<code>@parish.org</code>), or part of a name (<code>Bishop</code>).</span>
      </label>
      <label className="field">
        <span>Words that matter in a subject (one per line)</span>
        <textarea value={words} onChange={(e) => setWords(e.target.value)} placeholder={"urgent\ndeadline\nRSVP"} />
        <span className="muted">Whole words, not case-sensitive: <code>urgent</code> matches &quot;URGENT: read&quot; but not &quot;urgently&quot;.</span>
      </label>
      <button type="submit" disabled={busy}>Save</button>
      <span role="status" className="notice-inline"> {message}</span>
    </form>
  );
}

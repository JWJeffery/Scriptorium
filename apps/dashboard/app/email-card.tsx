import type { EmailData } from "../lib/widgets/email";

export default function EmailCard({ data }: { data: EmailData }) {
  return (
    <>
      <ul className="accounts">
        {data.accounts.map((account) => (
          <li key={account.label}>
            <strong>{account.label}</strong>
            {account.state === "ok" ? <span className="muted"> · {account.unread ?? 0} unread</span> : <span className="muted"> · {account.state === "error" ? "problem" : "not connected"}</span>}
            {account.message ? <div className="muted">{account.message}</div> : null}
            {account.action ? <div><a className="button small" href={account.action.href}>{account.action.label}</a></div> : null}
          </li>
        ))}
      </ul>
      {data.configured ? (
        data.important.length ? (
          <ul className="mail">
            {data.important.map((mail) => (
              <li key={mail.id}>
                <div className="mailtop"><span className="who">{mail.fromName}</span><span className="muted">{mail.timeLabel}</span></div>
                <div>{mail.subject}</div>
                <div className="muted">{mail.mailbox} · {mail.reasons.join(", ")}</div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Nothing important and unread right now.</p>
        )
      ) : (
        <p className="muted">Tell the dashboard whose mail and which words matter to you, and they will appear here.</p>
      )}
      <p><a href="/settings">Email settings</a></p>
    </>
  );
}

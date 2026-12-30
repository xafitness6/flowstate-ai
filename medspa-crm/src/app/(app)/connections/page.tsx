import { requireArea } from "@/lib/auth";
import { runJobsNow } from "@/lib/actions";
import { connectorKey, jobsKey, publicUrl, sheets, stripe, twilio } from "@/lib/env";
import { syncNow } from "@/lib/clinic-actions";
import { Flash, Header, type Search } from "@/components/ui";

export default async function Connections({ searchParams }: { searchParams: Search }) {
  const { db } = await requireArea("voice");
  const base = publicUrl() ?? "https://your-app-address";
  const sms = twilio(), pay = stripe(), sheet = sheets();
  const feeds = Object.entries(db.feeds ?? {});
  const rows = [
    { name: "Booking system connector", on: !!connectorKey(), what: connectorKey() ? "Accepts clients and appointments from another system, then checks its copy against what was sent." : "Off. Set MEDSPA_CONNECTOR_KEY (24+ characters) to turn it on.", url: `${base}/api/connector` },
    { name: "Voice agent", on: true, what: "Books, moves and cancels visits by phone.", url: `${base}/api/voice/tools/<tool>` },
    { name: "Texting (Twilio)", on: !!sms, what: sms ? `On, limited to ${sms.allow.size} allow-listed number(s). Replies and STOP arrive by webhook.` : "Off. Texts queue in Conversations.", url: `${base}/api/webhooks/twilio` },
    { name: "Deposits (Stripe test mode)", on: !!pay, what: pay ? `On: $${pay.deposit} deposit at online booking.` : "Off. Only test keys are accepted.", url: `${base}/api/webhooks/stripe` },
    { name: "Google Sheets (sheet of truth)", on: !!sheet && db.sheet?.ok !== false, what: !sheet ? "Off. Needs a Google service account and a sheet shared with it." : db.sheet ? `${db.sheet.message} Last tried ${new Date(db.sheet.at).toLocaleString("en-US", { timeZone: "America/New_York" })} ET.` : "Set up. Not synced yet.", url: sheet ? `https://docs.google.com/spreadsheets/d/${sheet.sheetId}` : "MEDSPA_SHEET_ID" },
    { name: "Scheduled jobs", on: !!jobsKey(), what: db.lastJobRun ? `Last reminders queued ${new Date(db.lastJobRun).toLocaleString("en-US", { timeZone: "America/New_York" })} ET.` : "Day-before reminders and sending, every 10 minutes on Cloudflare.", url: `${base}/api/jobs/run` },
  ];
  const failed = db.messages.filter((m) => m.status === "failed");
  return (
    <>
      <Header title="Connections" sub="What is wired up, and the addresses to paste into each provider">
        <form action={syncNow}><button className="ghost">Sync Google Sheet now</button></form>
        <form action={runJobsNow}><button>Run scheduled jobs now</button></form>
      </Header>
      <Flash sp={await searchParams} />
      <section className="card"><div className="scroll"><table>
        <thead><tr><th>Connection</th><th>Status</th><th>What it does</th><th>Address</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.name}><td><b>{r.name}</b></td><td><span className={`tag ${r.on ? "good" : "watch"}`}>{r.on ? "Ready" : "Not connected"}</span></td><td>{r.what}</td><td><code>{r.url}</code></td></tr>
        ))}</tbody>
      </table></div></section>
      {feeds.map(([source, r]) => (
        <section className="card" key={source}><h2>{source}: last check</h2>
          <p><span className={`tag ${r.drift.length || r.rejected.length ? "critical" : "good"}`}>{r.drift.length || r.rejected.length ? "! Needs a look" : "✓ Matches"}</span> {new Date(r.at).toLocaleString("en-US", { timeZone: "America/New_York" })} ET · {r.received} received · {r.added} added · {r.updated} updated · {r.unchanged} unchanged</p>
          {!!(r.drift.length + r.rejected.length) && <ul className="small">{[...r.drift, ...r.rejected].slice(0, 25).map((x) => <li key={x}>{x}</li>)}</ul>}
        </section>
      ))}
      <div className="two">
        <section className="card"><h2>Failed messages</h2>
          {!failed.length ? <p className="muted">None.</p> : <table><tbody>{failed.slice(-10).reverse().map((m) => <tr key={m.id}><td>{m.name}</td><td>{m.error}</td><td className="n">{m.attempts ?? 0} tries</td></tr>)}</tbody></table>}
        </section>
        <section className="card"><h2>Activity log</h2>
          <table><tbody>{db.audit.slice(-12).reverse().map((a, i) => <tr key={i}><td className="small muted">{new Date(a.at).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td><td className="small">{a.who}</td><td className="small">{a.what}</td></tr>)}</tbody></table>
          {!db.audit.length && <p className="muted">Nothing yet.</p>}
        </section>
      </div>
    </>
  );
}

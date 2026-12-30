import Link from "next/link";
import { canSeeLocation, requireArea } from "@/lib/auth";
import { sendMessage } from "@/lib/actions";
import { fmtDay, fmtTime } from "@/lib/time";
import { digits } from "@/lib/format";
import { twilio } from "@/lib/env";
import { Avatar, Flash, Header, locName, type Search } from "@/components/ui";

const when = (iso: string) => `${fmtDay(iso)}, ${fmtTime(iso, "America/New_York")} ET`;

export default async function Inbox({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("inbox");
  const sp = await searchParams;
  const threads = new Map<string, typeof db.messages>();
  for (const m of [...db.messages].sort((a, b) => a.at.localeCompare(b.at)))
    if (!m.locationId || canSeeLocation(user, m.locationId)) threads.set(m.phone, [...(threads.get(m.phone) ?? []), m]);
  const list = [...threads.values()].sort((a, b) => b.at(-1)!.at.localeCompare(a.at(-1)!.at)).slice(0, 60);
  const open = list.find((t) => digits(t[0].phone) === sp.t) ?? list[0];
  const client = open && db.clients.find((c) => c.phone === open[0].phone);
  return (
    <>
      <Header title="Conversations" sub="Texts, automated follow-ups and replies in one place" />
      <Flash sp={sp} />
      <div className="flash warning">{twilio() ? "Demo safety is on: texts only reach numbers on your allow list. Everything else stays queued." : "Messaging provider not connected: replies are queued here and not delivered."}</div>
      <div className="split" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.7fr)" }}>
        <section className="card" style={{ maxHeight: 640, overflowY: "auto", padding: 8 }}>
          {list.map((t) => {
            const last = t.at(-1)!;
            return (
              <Link key={last.phone} href={`/inbox?t=${digits(last.phone)}`} className="who" style={{ textDecoration: "none", padding: 10, borderRadius: 12, background: open === t ? "var(--surface2)" : undefined }}>
                <Avatar name={last.name} />
                <span style={{ minWidth: 0, flex: 1 }}>
                  <b>{last.name}</b>{t.some((m) => m.unread) && <span className="tag accent" style={{ marginLeft: 6 }}>New</span>}
                  <span className="small muted" style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{last.body}</span>
                </span>
              </Link>
            );
          })}
        </section>
        {open && (
          <section className="card">
            <div className="cardhead">
              <div className="who"><Avatar name={open[0].name} /><div><h3>{open[0].name}</h3><div className="small muted">{open[0].phone} · {locName(db, open[0].locationId)}</div></div></div>
              {client && <Link className="button ghost" href={`/clients/${client.id}`}>Client record</Link>}
            </div>
            <div style={{ maxHeight: 420, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
              {open.map((m) => (
                <div key={m.id} style={{ alignSelf: m.direction === "out" ? "flex-end" : "flex-start", maxWidth: "80%" }}>
                  <div style={{ padding: "9px 14px", borderRadius: 16, background: m.direction === "out" ? "color-mix(in srgb, var(--accent) 20%, var(--surface))" : "var(--surface2)" }}>{m.body}</div>
                  <div className="small muted">{when(m.at)}{m.auto && ` · auto: ${m.auto}`}{m.direction === "out" && ` · ${m.status}`}{m.error && `: ${m.error}`}</div>
                </div>
              ))}
            </div>
            <form action={sendMessage} className="row" style={{ marginTop: 14 }}>
              <input type="hidden" name="phone" value={open[0].phone} /><input type="hidden" name="back" value={`/inbox?t=${digits(open[0].phone)}`} />
              <input name="body" placeholder="Write a reply…" required style={{ flex: 1 }} aria-label="Reply" /><button>Queue reply</button>
            </form>
          </section>
        )}
      </div>
    </>
  );
}

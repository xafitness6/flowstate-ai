import { headers } from "next/headers";
import { requireArea } from "@/lib/auth";
import { resetDemo, simulateVoice } from "@/lib/actions";
import { TOOLS } from "@/lib/voice";
import { addDays } from "@/lib/time";
import { Flash, Header, type Search } from "@/components/ui";

export default async function Voice({ searchParams }: { searchParams: Search }) {
  await requireArea("voice");
  const sp = await searchParams;
  const h = await headers();
  const host = h.get("host") ?? "localhost:3200";
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
  const date = addDays(new Date().toISOString().slice(0, 10), 2);
  const example = JSON.stringify({ location: "Buckhead", service: "HydraFacial", date }, null, 2);
  return (
    <>
      <Header title="Voice agent setup" sub="Connect Vapi, Retell, or anything that can POST JSON" />
      <Flash sp={sp} />
      <section className="card">
        <h2>Endpoints</h2>
        <table><tbody>
          <tr><td>Vapi server URL</td><td><code>{origin}/api/voice/vapi</code></td></tr>
          <tr><td>Retell function and webhook URL</td><td><code>{origin}/api/voice/retell</code></td></tr>
          <tr><td>Any other platform</td><td><code>{origin}/api/voice/tools/&lt;tool_name&gt;</code></td></tr>
          <tr><td>Function definitions (JSON)</td><td><code>{origin}/api/voice/manifest</code></td></tr>
        </tbody></table>
        <p className="muted">Send <code>Authorization: Bearer &lt;MEDSPA_VOICE_API_KEY&gt;</code> on every request. The key is never shown here.</p>
      </section>
      <section className="card">
        <h2>Try a tool <span className="small muted">runs for real against the demo data</span></h2>
        <form action={simulateVoice}>
          <p><select name="tool" defaultValue={sp.tool ?? "check_availability"} aria-label="Tool">{TOOLS.map((t) => <option key={t.name}>{t.name}</option>)}</select></p>
          <textarea name="args" rows={6} style={{ width: "100%", fontFamily: "monospace" }} defaultValue={sp.args ?? example} aria-label="Arguments as JSON" />
          <p><button>Run</button></p>
        </form>
        {sp.result && <pre>{sp.result}</pre>}
      </section>
      <section className="card scroll">
        <h2>Tools your agent gets</h2>
        <table><tbody>{TOOLS.map((t) => (
          <tr key={t.name}><td><code>{t.name}</code></td><td>{t.description}<div className="small muted">{Object.keys(t.params).join(", ") || "no arguments"}</div></td></tr>
        ))}</tbody></table>
      </section>
      <section className="card">
        <h2>Suggested agent instructions</h2>
        <pre>{`You are the front desk for Aurelia med spas. Ask which location the caller wants.
Never give medical advice, dosing, or judge whether a treatment is safe for someone: use request_callback.
Check availability before offering a time. Read back service, location, date and time, and get a clear yes before booking.
Only say something is booked after the tool returns ok: true. If a tool fails, offer a callback.
Tell the caller the call may be recorded.`}</pre>
      </section>
      <section className="card">
        <h2>Reset demo data</h2>
        <p className="muted">Erases every change, including added employees, and rebuilds the demo around today. Use it before a pitch.</p>
        <form action={resetDemo} className="row"><input name="confirm" placeholder="Type RESET" aria-label="Type RESET to confirm" /><button className="ghost">Reset</button></form>
      </section>
    </>
  );
}

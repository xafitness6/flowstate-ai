"use client";
import { useActionState } from "react";
import { runImport } from "@/lib/ops-actions";

export function ImportForm({ locations }: { locations: { id: string; name: string }[] }) {
  const [report, action, busy] = useActionState(runImport, null);
  return (
    <>
      <form action={action} className="card stack" onReset={(e) => e.preventDefault()}>
        <label>This file holds <select name="kind"><option value="clients">Clients</option><option value="appointments">Appointments</option><option value="packages">Prepaid packages</option></select></label>
        <label>Location if the file has no location column <select name="locationId">{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label>CSV file <input type="file" name="file" accept=".csv,text/csv" required /></label>
        <div className="row"><button className="ghost" name="mode" value="check" disabled={busy}>Check the file</button><button name="mode" value="import" disabled={busy}>Import</button></div>
      </form>
      {report && (
        <section className="card" aria-live="polite">
          {report.error ? <p><span className="tag critical">! {report.error}</span></p> : (
            <>
              <h2>{report.added} to add · {report.already} already here · {report.skipped.length} skipped</h2>
              <p className="small muted">Columns used: {report.matched.join(", ")}.{report.ignored.length ? ` Ignored: ${report.ignored.join(", ")}.` : ""}</p>
              {!!report.newServices.length && <p>New services created: {report.newServices.join(", ")}. Check their length and price in Booking setup.</p>}
              {!!report.skipped.length && <ul>{report.skipped.slice(0, 25).map((s) => <li key={s}>{s}</li>)}</ul>}
            </>
          )}
        </section>
      )}
    </>
  );
}

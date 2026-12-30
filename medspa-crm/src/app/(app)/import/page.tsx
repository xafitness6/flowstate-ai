import { requireArea, visibleLocations } from "@/lib/auth";
import { ImportForm } from "@/components/ImportForm";
import { Header } from "@/components/ui";

export default async function Import() {
  const { db, user } = await requireArea("import");
  return (
    <>
      <Header title="Import and export" sub="Move in from the old system, and take your data out any time" />
      <p className="note">Export CSV files from the current system and load them in this order: team first (add them under Team), then clients, appointments, packages. Check the file before importing. Loading the same file twice adds nothing.</p>
      <p className="note"><b>This is a demo system. Do not load real client or patient information yet.</b></p>
      <ImportForm locations={visibleLocations(db, user).map((l) => ({ id: l.id, name: l.name }))} />
      <section className="card"><h2>Export</h2>
        <p className="row"><a className="button ghost" href="/export/clients">Clients</a> <a className="button ghost" href="/export/appointments">Appointments</a> <a className="button ghost" href="/export/packages">Packages</a></p>
      </section>
    </>
  );
}

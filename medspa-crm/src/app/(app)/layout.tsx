import { redirect } from "next/navigation";
import { ACCESS, currentUser, type Area } from "@/lib/auth";
import { logout, setLook } from "@/lib/actions";
import { readDB, storageKind } from "@/lib/store";
import { label } from "@/lib/format";
import { cookies } from "next/headers";
import { MobileBar, MobileMenu, NavLinks } from "@/components/Nav";

export const dynamic = "force-dynamic";

const GROUPS: { title: string; links: [Area, string, string, string][] }[] = [
  { title: "Lead", links: [["dashboard", "/", "Command center", "home"], ["reports", "/reports", "Reports", "chart"]] },
  { title: "Front of house", links: [["desk", "/desk", "Front desk", "alert"], ["schedule", "/schedule", "Schedule", "calendar"], ["clinic", "/clinic", "Clinic board", "shield"], ["clients", "/clients", "Clients", "users"], ["inbox", "/inbox", "Conversations", "chat"], ["tasks", "/tasks", "Tasks", "check"]] },
  { title: "Growth", links: [["recall", "/recall", "Rebook & packages", "money"], ["leads", "/leads", "Lead pipeline", "funnel"], ["calls", "/calls", "Voice calls", "phone"], ["marketing", "/marketing", "Marketing", "spark"], ["reviews", "/reviews", "Reputation", "star"], ["automations", "/automations", "Automations", "bolt"]] },
  { title: "Operations", links: [["team", "/team", "Team", "team"], ["pay", "/pay", "Commission", "money"], ["setup", "/setup", "Booking setup", "calendar"], ["import", "/import", "Import & export", "box"], ["products", "/products", "Products", "chart"], ["inventory", "/inventory", "Inventory", "box"], ["voice", "/voice", "Voice agent", "mic"], ["voice", "/connections", "Connections", "bolt"]] },
];
const SWATCH = { studio: "#d9d9d6", ivory: "#f1e9da", noir: "#151311", blush: "#d98ba0", emerald: "#10b981" };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser(await readDB());
  if (!user) redirect("/login");
  const look = (await cookies()).get("medspa_look")?.value ?? "studio";
  const groups = GROUPS.map((g) => ({ title: g.title, links: g.links.filter(([a]) => ACCESS[user.role].includes(a)).map(([, href, text, icon]) => ({ href, text, icon })) })).filter((g) => g.links.length);
  return (
    <div className="shell">
      <nav aria-label="Main">
        <div className="brand">AURELIA</div>
        <small>Medical aesthetics</small>
        <NavLinks groups={groups} />
        <MobileMenu links={groups.flatMap((g) => g.links)}>
          <a href="/account">My account</a>
          <form action={logout}><button className="ghost">Sign out</button></form>
        </MobileMenu>
        <MobileBar links={groups.flatMap((g) => g.links)} />
        <div className="me">
          <strong><a href="/account">{user.name}</a></strong>
          <span className="small">{label(user.role)} · demo data · {storageKind()}</span>
          <form action={setLook} className="swatches" aria-label="Choose a look">
            {Object.entries(SWATCH).map(([k, v]) => <button key={k} name="look" value={k} title={`${label(k)} look`} aria-label={`${label(k)} look`} aria-pressed={look === k} style={{ background: v }} />)}
          </form>
          <form action={logout}><button className="ghost" style={{ color: "inherit" }}>Sign out</button></form>
        </div>
      </nav>
      <div style={{ minWidth: 0 }}>
        <div className="topbar">
          {ACCESS[user.role].includes("clients") && <form action="/clients"><input type="search" name="q" placeholder="Search clients by name, phone or tag…" aria-label="Search clients" /></form>}
          <a className="button ghost booklink" href="/book" target="_blank">Online booking page ↗</a>
          <span className="tag watch">Example data</span>
          <span className="small muted today">{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/New_York" })}</span>
        </div>
        <main>{children}</main>
      </div>
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { ACCESS, currentUser, type Area } from "@/lib/auth";
import { logout } from "@/lib/actions";
import { readDB, storageKind } from "@/lib/store";
import { label } from "@/lib/format";

export const dynamic = "force-dynamic";

const NAV: [Area, string, string][] = [
  ["dashboard", "/", "Command center"], ["schedule", "/schedule", "Schedule"], ["clients", "/clients", "Clients"],
  ["leads", "/leads", "Lead pipeline"], ["calls", "/calls", "Voice calls"], ["tasks", "/tasks", "Tasks"],
  ["team", "/team", "Team"], ["inventory", "/inventory", "Inventory"], ["voice", "/voice", "Voice agent setup"],
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser(await readDB());
  if (!user) redirect("/login");
  return (
    <div className="shell">
      <nav aria-label="Main">
        <div className="brand">AURELIA</div>
        {NAV.filter(([a]) => ACCESS[user.role].includes(a)).map(([, href, text]) => <Link key={href} href={href}>{text}</Link>)}
        <div className="me">
          <strong>{user.name}</strong>{label(user.role)} · demo data · {storageKind()}
          <form action={logout}><button style={{ marginTop: 8 }}>Sign out</button></form>
        </div>
      </nav>
      <main>{children}</main>
    </div>
  );
}

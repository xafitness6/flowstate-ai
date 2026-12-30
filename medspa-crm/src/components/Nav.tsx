"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

export function NavLinks({ groups }: { groups: { title: string; links: { href: string; text: string; icon: string }[] }[] }) {
  const path = usePathname();
  return (
    <>
      {groups.map((g) => (
        <div key={g.title} style={{ display: "contents" }}>
          <div className="navgroup">{g.title}</div>
          {g.links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={(l.href === "/" ? path === "/" : path.startsWith(l.href)) ? "page" : undefined}>
              <Icon name={l.icon} />{l.text}
            </Link>
          ))}
        </div>
      ))}
    </>
  );
}

/** Phone layout: five thumb-sized destinations along the bottom. */
export function MobileBar({ links }: { links: { href: string; text: string; icon: string }[] }) {
  const path = usePathname();
  const want = ["/", "/schedule", "/inbox", "/clients", "/tasks"];
  return (
    <div className="mobilebar">
      {links.filter((l) => want.includes(l.href)).map((l) => (
        <Link key={l.href} href={l.href} aria-current={path === l.href ? "page" : undefined}>
          <Icon name={l.icon} size={20} />{l.href === "/" ? "Home" : l.href === "/inbox" ? "Inbox" : l.text}
        </Link>
      ))}
    </div>
  );
}

/** Phone layout: every other screen lives behind one menu button (native popover). */
export function MobileMenu({ links, children }: { links: { href: string; text: string; icon: string }[]; children?: React.ReactNode }) {
  return (
    <>
      <button type="button" className="ghost menubtn" popoverTarget="menu">Menu</button>
      <div id="menu" popover="auto">
        {links.map((l) => (
          <Link key={l.href} href={l.href} onClick={() => document.getElementById("menu")?.hidePopover()}>
            <Icon name={l.icon} />{l.text}
          </Link>
        ))}
        {children}
      </div>
    </>
  );
}

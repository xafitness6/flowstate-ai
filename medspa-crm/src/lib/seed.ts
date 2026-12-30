import type { Appointment, Call, Client, DB, InventoryItem, Lead, Location, Service, Staff, Task } from "./types";
import { DAY, addDays, parts, weekday, zoned } from "./time";
import { hashPassword } from "./password";
import { demoPassword } from "./env";

// Entirely fictional demo data, generated relative to "today" so dashboards always look current.
export function seed(now = new Date()): DB {
  let s = 42;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  let n = 0;
  const id = (p: string) => `${p}_${(++n).toString(36)}`;

  const services: Service[] = [
    ["Neurotoxin (Botox/Dysport)", "Injectables", 30, 480],
    ["Dermal filler", "Injectables", 60, 750],
    ["Laser hair removal", "Laser", 45, 220],
    ["IPL photofacial", "Laser", 45, 350],
    ["RF microneedling", "Skin", 60, 600],
    ["HydraFacial", "Skin", 60, 225],
    ["Chemical peel", "Skin", 45, 180],
    ["Body contouring", "Body", 60, 800],
    ["Consultation", "Consult", 30, 0],
  ].map(([name, category, minutes, price], i) => ({
    id: `svc_${i + 1}`, name: name as string, category: category as string,
    minutes: minutes as number, price: price as number,
  }));

  // [name, city, tz, demand (appts/day), no-show rate, monthly goal]
  const spec: [string, string, string, number, number, number][] = [
    ["Buckhead", "Atlanta, GA", "America/New_York", 15, 0.04, 128000],
    ["Scottsdale", "Scottsdale, AZ", "America/Phoenix", 14, 0.05, 130000],
    ["River Oaks", "Houston, TX", "America/Chicago", 13, 0.06, 122000],
    ["Coral Gables", "Miami, FL", "America/New_York", 14, 0.13, 135000],
    ["Highland Park", "Dallas, TX", "America/Chicago", 12, 0.05, 112000],
    ["Newport Beach", "Newport Beach, CA", "America/Los_Angeles", 9, 0.07, 130000],
  ];
  const locations: Location[] = spec.map(([name, city, timezone, , , monthlyGoal], i) => ({
    id: `loc_${i + 1}`, name, city, timezone, phone: `(555) 010-${String(100 + i)}`,
    openHour: 9, closeHour: 18, openDays: [1, 2, 3, 4, 5, 6], monthlyGoal,
  }));

  const first = ["Ava","Mia","Sofia","Isabella","Camila","Harper","Ella","Grace","Chloe","Nora","Layla","Zoe","Maya","Leah","Priya","Jasmine","Olivia","Emma","Naomi","Elena","Marcus","Daniel","Julian","Andre","Victoria","Renee","Tara","Simone","Dana","Morgan"];
  const last = ["Reyes","Carter","Nguyen","Patel","Brooks","Hayes","Kim","Foster","Bennett","Rivera","Coleman","Price","Ward","Sutton","Delgado","Monroe","Ellis","Hart","Blake","Quinn","Vance","Okafor","Lindqvist","Moreau","Castillo"];
  const person = () => `${pick(first)} ${pick(last)}`;
  const phone = (i: number) => `+1555${String(2000000 + i)}`;

  const pw = hashPassword(demoPassword());
  const today = parts(now, "America/New_York").date;
  const staff: Staff[] = [{
    id: "st_owner", name: "Vivian Laurent", email: "owner@glow.demo", role: "owner", title: "Founder & CEO",
    locationIds: locations.map((l) => l.id), active: true, passwordHash: pw,
  }];
  locations.forEach((l, i) => {
    const k = i + 1;
    const add = (role: Staff["role"], title: string, email: string, license?: number) =>
      staff.push({
        id: id("st"), name: person(), email, role, title, locationIds: [l.id], active: true, passwordHash: pw,
        licenseExpires: license === undefined ? undefined : addDays(today, license),
      });
    add("manager", "Spa Director", `manager${k}@glow.demo`);
    add("front_desk", "Patient Coordinator", `frontdesk${k}@glow.demo`);
    add("provider", "Nurse Injector, RN", `provider${k}@glow.demo`, i === 3 ? 24 : 300);
    add("provider", "Aesthetic NP", `np${k}@glow.demo`, i === 1 ? 51 : 420);
    add("provider", "Master Esthetician", `esthetician${k}@glow.demo`, 200);
  });

  const sources = ["Instagram", "Google", "Referral", "Walk-in", "TikTok", "Website"];
  const clients: Client[] = [];
  const appointments: Appointment[] = [];
  const weights = [22, 12, 14, 8, 8, 14, 8, 4, 10];
  const pickService = () => {
    let r = rnd() * 100;
    return services[weights.findIndex((w) => (r -= w) < 0)] ?? services[0];
  };

  locations.forEach((l, li) => {
    const [, , , demand, noShow] = spec[li];
    const mine: Client[] = Array.from({ length: 600 }, () => {
      const name = person();
      const member = rnd() < 0.08;
      const c: Client = {
        id: id("cl"), name, phone: phone(n), email: `${name.toLowerCase().replace(" ", ".")}${n}@example.com`,
        locationId: l.id, createdAt: new Date(now.getTime() - Math.floor(rnd() * 420) * DAY).toISOString(),
        source: pick(sources), tags: rnd() < 0.08 ? ["VIP"] : [], smsConsent: rnd() < 0.85, notes: [],
        membership: member ? { plan: rnd() < 0.6 ? "Glow Club" : "Glow Club Elite", monthly: rnd() < 0.6 ? 149 : 299 } : undefined,
      };
      clients.push(c);
      return c;
    });
    const providers = staff.filter((p) => p.role === "provider" && p.locationIds.includes(l.id));
    // A slice of clients stops visiting ~100 days ago, so there is someone to win back.
    const lapsed = new Set(mine.slice(0, 20).map((c) => c.id));
    for (let offset = -150; offset <= 21; offset++) {
      const date = addDays(today, offset);
      if (!l.openDays.includes(weekday(date))) continue;
      const fill = offset > 0 ? Math.max(0.25, 1 - offset / 24) : 1;
      const count = Math.round(demand * fill * (0.8 + rnd() * 0.4));
      const busyUntil = providers.map(() => l.openHour * 60);
      for (let a = 0; a < count; a++) {
        const p = busyUntil.indexOf(Math.min(...busyUntil));
        const provider = providers[p];
        const injector = !provider.title.includes("Esthetician");
        let svc = pickService();
        for (let t = 0; t < 8 && !injector && svc.category === "Injectables"; t++) svc = pickService();
        const startMin = busyUntil[p] + (rnd() < 0.3 ? 30 : 0);
        if (startMin + svc.minutes > l.closeHour * 60) continue;
        busyUntil[p] = startMin + Math.ceil(svc.minutes / 15) * 15;
        const start = zoned(date, Math.floor(startMin / 60), startMin % 60, l.timezone);
        let client = pick(mine);
        for (let t = 0; t < 8 && offset > -100 && lapsed.has(client.id); t++) client = pick(mine);
        if (offset > -100 && lapsed.has(client.id)) continue;
        const past = start.getTime() < now.getTime();
        appointments.push({
          id: id("ap"), locationId: l.id, clientId: client.id, providerId: provider.id, serviceId: svc.id,
          start: start.toISOString(), minutes: svc.minutes, price: svc.price,
          status: past ? (rnd() < noShow ? "no_show" : "completed") : rnd() < (li === 3 ? 0.35 : 0.75) ? "confirmed" : "booked",
          channel: rnd() < 0.55 ? "front_desk" : rnd() < 0.75 ? "online" : "voice_agent",
        });
      }
    }
    mine.slice(0, 6).forEach((c) => c.tags.includes("VIP") || c.tags.push("VIP"));
  });

  const interests = services.slice(0, 8);
  const leads: Lead[] = Array.from({ length: 90 }, (_, i) => {
    const svc = pick(interests);
    return {
      id: id("ld"), name: person(), phone: phone(9000 + i), locationId: pick(locations).id, source: pick(sources),
      interest: svc.name, value: svc.price * 3,
      stage: pick(["new", "new", "contacted", "contacted", "consult_booked", "won", "won", "lost"] as const),
      createdAt: new Date(now.getTime() - Math.floor(rnd() * 30) * DAY).toISOString(),
    };
  });

  const calls: Call[] = Array.from({ length: 60 }, (_, i) => {
    const outcome = pick(["booked", "booked", "booked", "info", "info", "rescheduled", "cancelled", "lead", "callback", "missed"] as const);
    const name = person();
    const text = {
      booked: "Booked a new appointment.", info: "Asked about pricing and hours.", rescheduled: "Moved an appointment.",
      cancelled: "Cancelled an appointment.", lead: "New caller interested in filler; details captured.",
      callback: "Asked for a callback from a provider about aftercare.", missed: "Caller hung up before connecting.",
    }[outcome];
    return {
      id: id("call"), locationId: pick(locations).id, phone: phone(7000 + i), callerName: name,
      startedAt: new Date(now.getTime() - Math.floor(rnd() * 14 * DAY)).toISOString(),
      durationSec: outcome === "missed" ? 8 : 40 + Math.floor(rnd() * 260), outcome, summary: `[Demo] ${text}`,
    };
  });

  const tasks: Task[] = calls.filter((c) => c.outcome === "callback" || c.outcome === "missed").map((c) => ({
    id: id("tk"), title: `Call back ${c.callerName} (${c.outcome === "missed" ? "missed call" : "asked for callback"})`,
    locationId: c.locationId, phone: c.phone, due: c.startedAt, done: false, source: "voice_agent" as const,
  }));

  const inventory: InventoryItem[] = locations.flatMap((l, i) =>
    ([["Botox", "units", 600, 300, 6.5, 200], ["Dysport", "units", 500, 250, 2.2, 260],
      ["Hyaluronic filler", "syringes", 40, 20, 290, 160], ["HydraFacial tips", "tips", 90, 30, 18, 500],
      ["Numbing cream", "tubes", 30, 10, 22, 330]] as [string, string, number, number, number, number][])
      .map(([name, unit, onHand, reorderAt, unitCost, exp]) => ({
        id: id("inv"), locationId: l.id, name, unit, reorderAt, unitCost,
        onHand: i === 3 && name === "Botox" ? 150 : i === 5 && name === "Hyaluronic filler" ? 12 : Math.round(onHand * (0.7 + rnd() * 0.5)),
        expires: addDays(today, i === 5 && name === "Dysport" ? 33 : exp),
      })),
  );

  return { seededAt: now.toISOString(), locations, staff, services, clients, appointments, leads, calls, tasks, inventory, audit: [] };
}

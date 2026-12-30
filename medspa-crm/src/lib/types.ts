export type Role = "owner" | "manager" | "front_desk" | "provider";

export type Location = {
  id: string; name: string; city: string; timezone: string; phone: string;
  openHour: number; closeHour: number; openDays: number[]; // 0 = Sunday
  rooms?: number; // most visits at once; unset = no limit
  monthlyGoal: number;
};
export type Staff = {
  id: string; name: string; email: string; role: Role; title: string;
  locationIds: string[]; active: boolean; passwordHash: string;
  sessionVersion?: number; // bumping it signs the person out everywhere
  licenseExpires?: string; // YYYY-MM-DD, clinical staff
  commission?: number; // share of collected service revenue, providers
  shift?: { days: number[]; start: number; end: number }; // minutes after midnight; unset = location hours
};
export type Service = { id: string; name: string; category: string; minutes: number; price: number; buffer?: number; retired?: boolean };
export type Client = { ext?: string; /* "source:id" in another system */
  id: string; name: string; phone: string; email: string; locationId: string;
  createdAt: string; source: string; tags: string[]; smsConsent: boolean;
  membership?: { plan: string; monthly: number };
  notes: { at: string; by: string; text: string }[];
  consents: string[];
};
export type ApptStatus = "booked" | "confirmed" | "completed" | "no_show" | "cancelled";
export type Appointment = { ext?: string; /* "source:id" in another system */
  id: string; locationId: string; clientId: string; providerId: string; serviceId: string;
  start: string; minutes: number; price: number; status: ApptStatus;
  channel: "front_desk" | "online" | "voice_agent";
  policy?: { acceptedAt: string; hours: number }; cancel?: { at: string; late: boolean; by: "client" | "staff" };
  payment?: string; deposit?: { amount: number; status: "requested" | "paid" }; used?: { item: string; qty: number; unit: string };
};
export type LeadStage = "new" | "contacted" | "consult_booked" | "won" | "lost";
export type Lead = {
  id: string; name: string; phone: string; locationId: string; source: string;
  interest: string; stage: LeadStage; value: number; createdAt: string; clientId?: string;
};
export type CallOutcome = "booked" | "rescheduled" | "cancelled" | "lead" | "callback" | "info" | "missed";
export const DISPOSITIONS = ["booked", "rescheduled", "cancelled", "new_lead", "callback_needed", "question_answered", "complaint", "not_interested", "wrong_number", "spam"] as const;
export type Disposition = (typeof DISPOSITIONS)[number];
export type Call = {
  disposition?: Disposition;
  id: string; externalId?: string; locationId?: string; phone: string; callerName?: string;
  startedAt: string; durationSec: number; outcome: CallOutcome; summary: string;
  transcript?: string; recordingUrl?: string;
};
export type Task = {
  id: string; title: string; locationId?: string; assigneeId?: string; phone?: string;
  due: string; done: boolean; source: "voice_agent" | "manual" | "dashboard";
};
export type InventoryItem = {
  id: string; locationId: string; name: string; unit: string; onHand: number;
  reorderAt: number; unitCost: number; expires?: string;
};
export type Campaign = {
  id: string; name: string; audience: string; locationId?: string; message: string;
  recipients: number; createdAt: string; createdBy: string; status: "draft" | "ready";
};
export type Message = {
  id: string; phone: string; name: string; locationId?: string; channel: "sms" | "web" | "voice";
  direction: "in" | "out"; body: string; at: string;
  status: "received" | "queued" | "sending" | "sent" | "failed"; // stays queued until a messaging provider is connected
  attempts?: number; claimedAt?: string; error?: string; providerId?: string;
  auto?: string; unread?: boolean;
};
export type Trigger = "booking_created" | "visit_completed" | "no_show" | "missed_call" | "lead_created" | "appointment_reminder";
export type Automation = { id: string; name: string; trigger: Trigger; message: string; enabled: boolean; runs: number };
export type Review = { id: string; locationId: string; author: string; rating: number; text: string; source: string; at: string; reply?: string };
export type AuditEntry = { at: string; who: string; what: string };

/** A provider's order for one client after assessing them. */
export type Order = { id: string; clientId: string; locationId: string; services: string[]; assessedBy: string; at: string; validUntil: string; plan: string };
export type Screening = { id: string; clientId: string; appointmentId: string; at: string; by: string; flags: string[] };
export type Area_ = { area: string; units: number };
export type Chart = {
  id: string; appointmentId: string; clientId: string; locationId: string; providerId: string; at: string;
  productId: string; lot: string; qty: number; areas: Area_[]; note: string; photoIds: string[];
};
export type ProductKind = "injectable" | "retail" | "consumable";
export type Product = { id: string; name: string; kind: ProductKind; unit: string; cost: number; price: number; vendor: string };
export type Purchase = { id: string; date: string; locationId: string; productId: string; qty: number; unitCost: number; lot: string; expires?: string; vendor: string };
/** Stock that left the shelf other than through a chart. */
export type Movement = { id: string; date: string; locationId: string; productId: string; qty: number; kind: "sale" | "waste" | "use"; price?: number; note?: string };
/** Shelf count at the start of the current reconciliation period. */
export type Opening = { locationId: string; productId: string; date: string; qty: number };
export type Package = { id: string; clientId: string; locationId: string; serviceId: string; sessions: number; used: number; paid: number; at: string; expires: string };

export type TimeOff = { id: string; staffId: string; from: string; to: string; reason: string };
export type Waiting = { id: string; clientId: string; locationId: string; serviceId: string; from: string; to: string; at: string; done: boolean };

export type SyncReport = { at: string; received: number; added: number; updated: number; unchanged: number; rejected: string[]; drift: string[]; changes: string[] };

export type DB = {
  feeds?: Record<string, SyncReport>;
  timeOff: TimeOff[]; waitlist: Waiting[]; cancelHours?: number;
  orders: Order[]; screenings: Screening[]; charts: Chart[]; products: Product[]; purchases: Purchase[];
  movements: Movement[]; openings: Opening[]; packages: Package[];
  sheet?: { at: string; ok: boolean; message: string };
  sheetState?: { sheetId: string; ids: string[]; counts: Record<string, number> };
  seededAt: string;
  locations: Location[]; staff: Staff[]; services: Service[]; clients: Client[];
  appointments: Appointment[]; leads: Lead[]; calls: Call[]; tasks: Task[];
  inventory: InventoryItem[]; audit: AuditEntry[]; campaigns: Campaign[];
  messages: Message[]; automations: Automation[]; reviews: Review[];
  webhookIds?: string[]; lastJobRun?: string;
};

export const CONSENTS = ["Privacy notice", "Treatment consent", "Photo release"];
export const PAYMENTS = ["Card", "Cash", "Financing", "Gift card", "Membership credit"];

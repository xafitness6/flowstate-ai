export type Role = "owner" | "manager" | "front_desk" | "provider";

export type Location = {
  id: string; name: string; city: string; timezone: string; phone: string;
  openHour: number; closeHour: number; openDays: number[]; // 0 = Sunday
  monthlyGoal: number;
};
export type Staff = {
  id: string; name: string; email: string; role: Role; title: string;
  locationIds: string[]; active: boolean; passwordHash: string;
  sessionVersion?: number; // bumping it signs the person out everywhere
  licenseExpires?: string; // YYYY-MM-DD, clinical staff
  commission?: number; // share of collected service revenue, providers
};
export type Service = { id: string; name: string; category: string; minutes: number; price: number };
export type Client = {
  id: string; name: string; phone: string; email: string; locationId: string;
  createdAt: string; source: string; tags: string[]; smsConsent: boolean;
  membership?: { plan: string; monthly: number };
  notes: { at: string; by: string; text: string }[];
  consents: string[];
};
export type ApptStatus = "booked" | "confirmed" | "completed" | "no_show" | "cancelled";
export type Appointment = {
  id: string; locationId: string; clientId: string; providerId: string; serviceId: string;
  start: string; minutes: number; price: number; status: ApptStatus;
  channel: "front_desk" | "online" | "voice_agent";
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

export type DB = {
  seededAt: string;
  locations: Location[]; staff: Staff[]; services: Service[]; clients: Client[];
  appointments: Appointment[]; leads: Lead[]; calls: Call[]; tasks: Task[];
  inventory: InventoryItem[]; audit: AuditEntry[]; campaigns: Campaign[];
  messages: Message[]; automations: Automation[]; reviews: Review[];
  webhookIds?: string[]; lastJobRun?: string;
};

export const CONSENTS = ["Privacy notice", "Treatment consent", "Photo release"];
export const PAYMENTS = ["Card", "Cash", "Financing", "Gift card", "Membership credit"];

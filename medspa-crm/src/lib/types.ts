export type Role = "owner" | "manager" | "front_desk" | "provider";

export type Location = {
  id: string; name: string; city: string; timezone: string; phone: string;
  openHour: number; closeHour: number; openDays: number[]; // 0 = Sunday
  monthlyGoal: number;
};
export type Staff = {
  id: string; name: string; email: string; role: Role; title: string;
  locationIds: string[]; active: boolean; passwordHash: string;
  licenseExpires?: string; // YYYY-MM-DD, clinical staff
};
export type Service = { id: string; name: string; category: string; minutes: number; price: number };
export type Client = {
  id: string; name: string; phone: string; email: string; locationId: string;
  createdAt: string; source: string; tags: string[]; smsConsent: boolean;
  membership?: { plan: string; monthly: number };
  notes: { at: string; by: string; text: string }[];
};
export type ApptStatus = "booked" | "confirmed" | "completed" | "no_show" | "cancelled";
export type Appointment = {
  id: string; locationId: string; clientId: string; providerId: string; serviceId: string;
  start: string; minutes: number; price: number; status: ApptStatus;
  channel: "front_desk" | "online" | "voice_agent";
};
export type LeadStage = "new" | "contacted" | "consult_booked" | "won" | "lost";
export type Lead = {
  id: string; name: string; phone: string; locationId: string; source: string;
  interest: string; stage: LeadStage; value: number; createdAt: string; clientId?: string;
};
export type CallOutcome = "booked" | "rescheduled" | "cancelled" | "lead" | "callback" | "info" | "missed";
export type Call = {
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
export type AuditEntry = { at: string; who: string; what: string };

export type DB = {
  seededAt: string;
  locations: Location[]; staff: Staff[]; services: Service[]; clients: Client[];
  appointments: Appointment[]; leads: Lead[]; calls: Call[]; tasks: Task[];
  inventory: InventoryItem[]; audit: AuditEntry[];
};

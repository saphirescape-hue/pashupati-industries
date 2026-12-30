export type UserRole = "owner" | "management" | "office" | "store" | "floor";

export function canViewFull(role: UserRole | null | undefined): boolean {
  return role === "owner" || role === "management";
}

export function canApprove(role: UserRole | null | undefined): boolean {
  return role === "owner";
}

export const COMPANY = {
  name: "Pasupati Corrugated Industry",
  shortName: "Pasupati Corrugated",
  address: "Khudiram Pally, Eastern By-Pass Sevoke Road, Siliguri – 734 006.",
  phones: "9434011320/9832390101",
  email: "pasupaticorrugatedindustryslg@gmail.com",
  gstNo: "19AATFP9099H1Z4",
  city: "Siliguri",
  defaultSignatory: "Mr. Amit Agarwal",
} as const;

export type ProductionStage =
  | "corrugation"
  | "paper_cutting"
  | "pasting"
  | "rotary"
  | "rs4_printing"
  | "stitching"
  | "bundling";

export type JobStatus =
  | "draft"
  | "awaiting_material"
  | "in_production"
  | "done"
  | "cancelled";

export type PurchaseStatus =
  | "draft"
  | "approved"
  | "sent"
  | "partially_received"
  | "received"
  | "cancelled";

export type GrnLineStatus = "ok" | "not_received" | "defect" | "rate_issue";
export type TicketStatus = "open" | "resolved";
export type FgReason = "opening" | "production" | "dispatch" | "adjustment";
export type StockDirection = "in" | "used";

export const STAGES_ORDERED: ProductionStage[] = [
  "corrugation",
  "paper_cutting",
  "pasting",
  "rotary",
  "rs4_printing",
  "stitching",
  "bundling",
];

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: "Owner",
  management: "Management",
  office: "Office",
  store: "Store",
  floor: "Shop Floor",
};

export const STAGE_COUNTER_HINTS: Partial<Record<ProductionStage, string>> = {
  corrugation: "1 count = 1 sheet (2-ply paper)",
  paper_cutting: "1 count = 1 single paper sheet",
  rs4_printing: "1 count = 1 box printed",
};

export const STAGE_LABELS: Record<ProductionStage, string> = {
  corrugation: "Corrugation",
  paper_cutting: "Paper Cutting",
  pasting: "Pasting",
  rotary: "Rotary",
  rs4_printing: "RS4 & Printing",
  stitching: "Stitching",
  bundling: "Bundling",
};

export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  draft: "Draft",
  awaiting_material: "Waiting for material",
  in_production: "In production",
  done: "Done",
  cancelled: "Cancelled",
};

export const PO_STATUS_LABELS: Record<PurchaseStatus, string> = {
  draft: "Draft",
  approved: "Approved",
  sent: "Sent",
  partially_received: "Part received",
  received: "Received",
  cancelled: "Cancelled",
};

export const GRN_STATUS_LABELS: Record<GrnLineStatus, string> = {
  ok: "OK",
  not_received: "Not received",
  defect: "Defect",
  rate_issue: "Rate issue",
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  resolved: "Resolved",
};

export const FG_REASON_LABELS: Record<FgReason, string> = {
  opening: "Opening stock",
  production: "Production",
  dispatch: "Dispatch",
  adjustment: "Correction",
};

const numFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 2,
});

const intFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function formatIn(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "0";
  }
  return numFormatter.format(Number(value));
}

export function formatInt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "0";
  }
  return intFormatter.format(Math.trunc(Number(value)));
}

export function formatKg(value: number | null | undefined): string {
  return `${formatIn(value)} kg`;
}

export function formatRupee(value: number | null | undefined): string {
  const n = Number(value ?? 0);
  if (Number.isNaN(n)) return "₹0";
  return `₹${numFormatter.format(n)}`;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return String(value);
  return dateFormatter.format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return String(value);
  return dateTimeFormatter.format(d);
}

export function docJob(id: number | string): string {
  return `JC-${id}`;
}

export function docPo(id: number | string, poNumber?: string | null): string {
  if (poNumber && poNumber.trim().length > 0) return poNumber.trim();
  return `PCI/RMO/26-27/${String(id).padStart(3, "0")}`;
}

export function formatPaperLabel(p: {
  bf: number;
  gsm: number;
  width_inch: number;
  colour: string;
}): string {
  return `${p.bf} BF · ${p.gsm} GSM · ${formatIn(p.width_inch)}″ ${p.colour}`;
}

export function formatPlantLabel(p: {
  unit: string;
  section?: string | null;
}): string {
  return p.section ? `${p.unit} · ${p.section}` : p.unit;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysIsoDate(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function daysUntilIsoDate(isoDate: string): number {
  const parts = isoDate.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 0;
  const dueUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const istParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date())
    .split("-")
    .map(Number);
  const todayUtc = Date.UTC(istParts[0], istParts[1] - 1, istParts[2]);
  return Math.round((dueUtc - todayUtc) / 86_400_000);
}

export function formatDeadlineBadge(daysLeft: number): {
  label: string;
  tone: "red" | "amber" | "teal" | "neutral";
} {
  if (daysLeft < 0) {
    return { label: `${Math.abs(daysLeft)}d overdue`, tone: "red" };
  }
  if (daysLeft === 0) {
    return { label: "Due today", tone: "red" };
  }
  if (daysLeft <= 3) {
    return { label: `${daysLeft}d left`, tone: "amber" };
  }
  if (daysLeft <= 7) {
    return { label: `${daysLeft}d left`, tone: "teal" };
  }
  return { label: `${daysLeft}d left`, tone: "neutral" };
}

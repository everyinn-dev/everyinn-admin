/**
 * HK-1 client model of hourly housekeeping (Booking Core DTOs as the BFF relays them) + Vietnamese labels / formatting
 * shared by the housekeeper portal (/housekeeping) and the owner screen (/finance/housekeeping). Pure: Node tests cover it.
 *
 * Rules (Core is the authority): one cleaning = one booking = 1 hour right after checkout; counted when the booking is
 * confirmed and its checkout has passed; cancelled / no-show = not counted; extra hours always count; pay = hours × the
 * hourly rate of the day of the work.
 */
export type CleaningState = "planned" | "counted" | "void";
export type ExtraKind = "corridor" | "assist" | "other";

export interface HousekeeperRef {
  id: number;
  name: string | null;
}

export interface HousekeepingTask {
  bookingId: string;
  room: { id: string; name: string | null; roomNumber: string | null; roomClass: string | null; propertyId: string | null; propertyName: string | null };
  bookingType: string;
  checkinAt: string;
  checkoutAt: string;
  cleanStartAt: string;
  cleanEndAt: string;
  cleaningDate: string;
  bookingStatus: "pending" | "confirmed" | "cancelled" | "no_show";
  state: CleaningState;
  minutes: number;
  numGuests: number;
  /** null for a housekeeper */
  guestName: string | null;
  housekeeper: HousekeeperRef | null;
  /** 0 = never assigned; send as expectedVersion */
  assignmentVersion: number;
  hourlyRate?: number;
  amount?: number;
}

export interface HousekeepingTaskList {
  from: string;
  to: string;
  housekeeperId: number | null;
  computedAt: string;
  tasks: HousekeepingTask[];
  counts: { total: number; assigned: number; unassigned: number };
}

export interface ExtraHours {
  id: string;
  housekeeper: HousekeeperRef;
  workDate: string;
  minutes: number;
  kind: ExtraKind;
  kindLabel: string;
  note: string | null;
  createdBy: HousekeeperRef;
  version: number;
  createdAt: string;
  updatedAt: string;
  hourlyRate?: number;
  amount?: number;
  deleted?: boolean;
}

export interface HousekeepingRates {
  current: number;
  rates: { effectiveFrom: string; hourlyRate: number; setBy: string | null; updatedAt: string }[];
}

export interface MonthTotals {
  cleanings: { counted: number; planned: number; void: number };
  cleaningMinutes: number;
  extraMinutes: number;
  totalMinutes: number;
  amount: number;
  plannedMinutes: number;
  plannedAmount: number;
}

export interface HousekeepingReport {
  month: string;
  computedAt: string;
  rates: { effectiveFrom: string; hourlyRate: number }[];
  rows: ({ housekeeperId: number; name: string | null } & MonthTotals)[];
  totals: MonthTotals;
  detail: { housekeeperId: number; cleanings: HousekeepingTask[]; extras: ExtraHours[] } | null;
}

export interface HousekeeperAccount {
  id: number;
  name: string;
  login: string;
  isActive: boolean;
}

export const emptyMonthTotals = (): MonthTotals => ({
  cleanings: { counted: 0, planned: 0, void: 0 },
  cleaningMinutes: 0,
  extraMinutes: 0,
  totalMinutes: 0,
  amount: 0,
  plannedMinutes: 0,
  plannedAmount: 0,
});

export const CLEANING_STATE_LABEL: Record<CleaningState, string> = { planned: "Dự kiến", counted: "Đã tính", void: "Không tính" };
/** light theme: amber waiting, emerald ok, slate void */
export const CLEANING_STATE_TONE: Record<CleaningState, string> = {
  planned: "bg-amber-50 text-amber-700 border-amber-200",
  counted: "bg-emerald-50 text-emerald-700 border-emerald-200",
  void: "bg-slate-100 text-slate-500 border-slate-200",
};
export const EXTRA_KIND_OPTIONS: { value: ExtraKind; label: string }[] = [
  { value: "corridor", label: "Dọn hành lang" },
  { value: "assist", label: "Phụ giúp" },
  { value: "other", label: "Khác" },
];

/** 90 → "1,5 giờ"; 60 → "1 giờ" */
export function formatHours(minutes: number): string {
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} giờ`;
}

export function formatVnd(n: number): string {
  return `${Math.round(n).toLocaleString("vi-VN")}đ`;
}

const VN_OFFSET_MS = 7 * 3600_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** "14:00" in Vietnam time. */
export function vnTime(isoInstant: string): string {
  const d = new Date(Date.parse(isoInstant) + VN_OFFSET_MS);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "T6, 05/12" from YYYY-MM-DD. */
export function vnDayLabel(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const dow = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][d.getUTCDay()];
  return `${dow}, ${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** Today (YYYY-MM-DD) in Vietnam time. */
export function vnToday(nowMs = Date.now()): string {
  return new Date(nowMs + VN_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** "2026-12" → "Tháng 12/2026" */
export function monthLabel(month: string): string {
  return `Tháng ${Number(month.slice(5, 7))}/${month.slice(0, 4)}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/** Tasks grouped by cleaning day, in order. */
export function groupByDay<T extends { cleaningDate: string }>(tasks: readonly T[]): { date: string; items: T[] }[] {
  const out = new Map<string, T[]>();
  for (const t of tasks) {
    const list = out.get(t.cleaningDate) ?? [];
    list.push(t);
    out.set(t.cleaningDate, list);
  }
  return [...out.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, items]) => ({ date, items }));
}

/** Two cleanings of one housekeeper overlap in time (the owner is warned, not blocked). */
export function overlapsFor(tasks: readonly HousekeepingTask[], housekeeperId: number, candidate: Pick<HousekeepingTask, "bookingId" | "cleanStartAt" | "cleanEndAt">): HousekeepingTask[] {
  const s = Date.parse(candidate.cleanStartAt);
  const e = Date.parse(candidate.cleanEndAt);
  return tasks.filter(
    (t) => t.bookingId !== candidate.bookingId && t.housekeeper?.id === housekeeperId && t.state !== "void" && Date.parse(t.cleanStartAt) < e && s < Date.parse(t.cleanEndAt),
  );
}

/** Plain-text table for "Sao chép bảng" (pay run). */
export function reportAsText(r: Pick<HousekeepingReport, "month" | "rows" | "totals">): string {
  const lines = [`Housekeeping — ${monthLabel(r.month)}`, "Người dọn | Lần dọn | Giờ phát sinh | Tổng giờ | Thành tiền"];
  for (const row of r.rows) {
    lines.push(`${row.name ?? `#${row.housekeeperId}`} | ${row.cleanings.counted} | ${formatHours(row.extraMinutes)} | ${formatHours(row.totalMinutes)} | ${formatVnd(row.amount)}`);
  }
  lines.push(`Tổng | ${r.totals.cleanings.counted} | ${formatHours(r.totals.extraMinutes)} | ${formatHours(r.totals.totalMinutes)} | ${formatVnd(r.totals.amount)}`);
  return lines.join("\n");
}

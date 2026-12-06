/**
 * HK-1 owner screen (/finance/housekeeping) pure helpers: date-range checks, the month window, hour input parsing,
 * report rows merged with the housekeeper accounts, overlap warnings, the 409 details of a bulk assignment.
 * No React, no fetch: Node tests cover it (test/housekeepingAdmin.test.mjs).
 */
import { formatHours, overlapsFor, vnTime } from "./housekeeping.ts";
import type { HousekeeperAccount, HousekeepingReport, HousekeepingTask, MonthTotals } from "./housekeeping.ts";

export const MAX_TASK_DAYS = 62;
export const MAX_BULK = 30;
export const MIN_EXTRA_MINUTES = 30;
export const MAX_EXTRA_MINUTES = 720;
export const HK_TABS = ["assign", "extras", "report", "rates"] as const;
export type HkTab = (typeof HK_TABS)[number];
export const HK_TAB_LABEL: Record<HkTab, string> = { assign: "Phân công", extras: "Giờ phát sinh", report: "Báo cáo tháng", rates: "Đơn giá" };

const zeroTotals = (): MonthTotals => ({
  cleanings: { counted: 0, planned: 0, void: 0 },
  cleaningMinutes: 0,
  extraMinutes: 0,
  totalMinutes: 0,
  amount: 0,
  plannedMinutes: 0,
  plannedAmount: 0,
});

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export const isDate = (v: unknown): v is string => typeof v === "string" && DATE.test(v);
export const isMonth = (v: unknown): v is string => typeof v === "string" && MONTH.test(v);

/** `?tab=` → a known tab (default Phân công). */
export function tabOf(v: string | null | undefined): HkTab {
  return (HK_TABS as readonly string[]).includes(v ?? "") ? (v as HkTab) : "assign";
}

/** Inclusive number of days from → to (0 or less when reversed). */
export function rangeDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Vietnamese error for the Phân công date range, or null when it is fine (1..62 days, like Booking Core). */
export function taskRangeError(from: string, to: string): string | null {
  if (!isDate(from) || !isDate(to)) return "Vui lòng chọn ngày hợp lệ.";
  const n = rangeDays(from, to);
  if (n < 1) return "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.";
  if (n > MAX_TASK_DAYS) return `Tối đa ${MAX_TASK_DAYS} ngày mỗi lần xem.`;
  return null;
}

/** "2026-02" → { from: "2026-02-01", to: "2026-02-28" }. */
export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

/** "1,5" / "1.5" / "2" giờ → minutes (90 / 90 / 120), or null unless 0,5..12 in steps of 0,5. */
export function hoursToMinutes(input: string): number | null {
  const s = input.trim().replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return null;
  const minutes = Math.round(Number(s) * 60);
  if (minutes < MIN_EXTRA_MINUTES || minutes > MAX_EXTRA_MINUTES || minutes % 30 !== 0) return null;
  return minutes;
}

/** 90 → "1,5" (the value shown back in the hours input). */
export function minutesToHoursInput(minutes: number): string {
  return String(minutes / 60).replace(".", ",");
}

/** "70.000" / "70000" / "70 000" → 70000, or null (0..10.000.000 đ). */
export function parseRate(input: string): number | null {
  const s = input.replace(/[.\s,đ]/g, "");
  if (!/^\d{1,8}$/.test(s)) return null;
  const n = Number(s);
  return n <= 10_000_000 ? n : null;
}

export type ReportRow = { housekeeperId: number; name: string | null; isActive: boolean; hasAccount: boolean } & MonthTotals;

/**
 * Report rows + every active housekeeper account that has no row yet (zeros), sorted by name. Names come from the
 * account when there is one (the report keeps the snapshot taken at assignment time).
 */
export function mergeReportRows(report: Pick<HousekeepingReport, "rows">, accounts: readonly HousekeeperAccount[]): ReportRow[] {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const seen = new Set<number>();
  const out: ReportRow[] = report.rows.map((r) => {
    seen.add(r.housekeeperId);
    const acc = byId.get(r.housekeeperId);
    return { ...r, name: acc?.name ?? r.name, isActive: acc?.isActive ?? false, hasAccount: Boolean(acc) };
  });
  for (const a of accounts) {
    if (seen.has(a.id) || !a.isActive) continue;
    out.push({ housekeeperId: a.id, name: a.name, isActive: true, hasAccount: true, ...zeroTotals() });
  }
  return out.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "vi") || a.housekeeperId - b.housekeeperId);
}

/** Owner warning when giving `housekeeperId` this cleaning makes two of their cleanings overlap (null = none). */
export function overlapWarning(tasks: readonly HousekeepingTask[], housekeeperId: number, task: HousekeepingTask): string | null {
  const hits = overlapsFor(tasks, housekeeperId, task);
  if (hits.length === 0) return null;
  const list = hits.map((t) => `${t.room.roomNumber ?? t.room.name ?? t.room.id} (${vnTime(t.cleanStartAt)}–${vnTime(t.cleanEndAt)})`).join(", ");
  return `Trùng giờ dọn với ${list}.`;
}

/** Overlap warnings for a bulk assignment: against the current list and between the selected cleanings themselves. */
export function bulkOverlapWarning(tasks: readonly HousekeepingTask[], housekeeperId: number, selected: readonly HousekeepingTask[]): string | null {
  const assumed = tasks.map((t) => (selected.some((s) => s.bookingId === t.bookingId) ? { ...t, housekeeper: { id: housekeeperId, name: null } } : t));
  const rooms = new Set<string>();
  for (const s of selected) {
    for (const hit of overlapsFor(assumed, housekeeperId, s)) rooms.add(hit.room.roomNumber ?? hit.room.name ?? hit.room.id);
  }
  return rooms.size ? `Có ca dọn trùng giờ (${[...rooms].join(", ")}). Vẫn có thể phân công nếu người dọn kịp làm.` : null;
}

/** A cleaning can get a (new) housekeeper unless its booking was cancelled / no-show. */
export const assignable = (t: Pick<HousekeepingTask, "state">): boolean => t.state !== "void";

/** Booking ids a bulk 409 (VERSION_CONFLICT) names, from the BFF error body. */
export function conflictIds(body: unknown): string[] {
  const ids = (body as { details?: { bookingIds?: unknown } } | null)?.details?.bookingIds;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
}

/** Error message from a BFF error body (`{ error: string, code }`), with a fallback. */
export function errorText(body: unknown, fallback: string): string {
  const e = (body as { error?: unknown } | null)?.error;
  if (typeof e === "string" && e.trim()) return e;
  if (e && typeof e === "object" && typeof (e as { message?: unknown }).message === "string") return (e as { message: string }).message;
  return fallback;
}

export const isHousekeepingDisabled = (status: number, body: unknown): boolean =>
  status === 404 && (body as { code?: unknown } | null)?.code === "HOUSEKEEPING_DISABLED";

/** Rate in force on `date` (rates in any order). */
export function rateOnDate(rates: readonly { effectiveFrom: string; hourlyRate: number }[], date: string): number | null {
  let best: { effectiveFrom: string; hourlyRate: number } | null = null;
  for (const r of rates) if (r.effectiveFrom <= date && (!best || r.effectiveFrom > best.effectiveFrom)) best = r;
  return best ? best.hourlyRate : null;
}

/** Text under the new-rate form: what the change does to past / future days. */
export function rateChangeNote(effectiveFrom: string, today: string): { tone: "amber" | "slate"; text: string } {
  if (isDate(effectiveFrom) && effectiveFrom < today) {
    return { tone: "amber", text: `Ngày áp dụng ở quá khứ: thu nhập từ ${effectiveFrom} đến nay sẽ được tính lại theo đơn giá mới (đến mốc đơn giá kế tiếp, nếu có).` };
  }
  return { tone: "slate", text: "Những ngày trước ngày áp dụng giữ đơn giá cũ; từ ngày áp dụng trở đi tính theo đơn giá mới." };
}

/** "3 lần dọn · 1,5 giờ phát sinh" one-liner for a report row. */
export function rowSummary(t: Pick<MonthTotals, "cleanings" | "extraMinutes">): string {
  return `${t.cleanings.counted} lần dọn · ${formatHours(t.extraMinutes)} phát sinh`;
}

export const BOOKING_TYPE_LABEL: Record<string, string> = { hourly: "Theo giờ", overnight: "Qua đêm", dayuse: "Theo ngày" };
export const BOOKING_STATUS_LABEL: Record<string, string> = { pending: "Chờ xác nhận", confirmed: "Đã xác nhận", cancelled: "Đã huỷ", no_show: "Không đến" };

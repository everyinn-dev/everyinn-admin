/**
 * PTN-L partner "Thu nhập": month-range helpers (business time UTC+7) and the Booking Core report shape
 * (`GET /internal/v1/reports/partner-commissions`, forced to the partner's own id by Core). Pure — Node-tested,
 * used by the BFF (`/api/partner/commissions`) and the page (`/partner/income`).
 */

export const INCOME_MAX_MONTHS = 12;
export const INCOME_DEFAULT_MONTHS = 3;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const VN_OFFSET_MS = 7 * 3600 * 1000;

export interface CommissionMoney {
  bookings: number;
  listPrice: number;
  serviceFee: number;
  guestTotal: number;
  commission: { provisional: number; earned: number; void: number };
}

export interface CommissionRow extends CommissionMoney {
  partnerId: number;
  partnerName: string | null;
  month: string;
}

/**
 * PTN-P one booking of the report (when Core sends `items`). Bookings a partner held and paid itself (source 'hold')
 * have no request: `requestRef` null → the booking code is shown instead.
 */
export interface CommissionItem {
  source?: "request" | "hold" | string;
  bookingCode?: string | null;
  requestRef?: string | null;
  checkinAt?: string | null;
  guestTotal: number;
  commission: number;
  commissionStatus?: "provisional" | "earned" | "void" | string;
}

export interface CommissionReport {
  from: string;
  to: string;
  basis: "checkin";
  computedAt: string;
  rows: CommissionRow[];
  totals: CommissionMoney;
  /** PTN-P (optional): per-booking lines */
  items?: CommissionItem[];
}

/** The reference shown for a report line: the request code, else (source 'hold') the booking code. */
export function commissionItemRef(item: Pick<CommissionItem, "requestRef" | "bookingCode">): string {
  return item.requestRef || item.bookingCode || "—";
}

export const isMonth = (v: unknown): v is string => typeof v === "string" && MONTH_RE.test(v);

/** "YYYY-MM" of an instant in Vietnam time. */
export function vnMonthOf(ms: number): string {
  return new Date(ms + VN_OFFSET_MS).toISOString().slice(0, 7);
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + delta;
  return `${String(Math.floor(idx / 12)).padStart(4, "0")}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/** Months from `from` to `to`, both included (≤ 0 when `to` is before `from`). */
export function monthSpan(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  return (ty - fy) * 12 + (tm - fm) + 1;
}

/** Default range: the last 3 months, this month included (e.g. 10/2026 → 12/2026). */
export function defaultIncomeRange(nowMs: number = Date.now()): { from: string; to: string } {
  const to = vnMonthOf(nowMs);
  return { from: addMonths(to, -(INCOME_DEFAULT_MONTHS - 1)), to };
}

/** null when valid, else the Vietnamese error shown to the partner. */
export function incomeRangeError(from: string, to: string): string | null {
  if (!isMonth(from) || !isMonth(to)) return "Tháng phải có dạng YYYY-MM.";
  const span = monthSpan(from, to);
  if (span < 1) return "Tháng bắt đầu phải trước hoặc bằng tháng kết thúc.";
  if (span > INCOME_MAX_MONTHS) return `Chỉ xem tối đa ${INCOME_MAX_MONTHS} tháng một lần.`;
  return null;
}

/** "12/2026" */
export const monthLabel = (m: string): string => `${m.slice(5)}/${m.slice(0, 4)}`;

/** Months listed newest first for the pickers: this month back `count - 1` months. */
export function recentMonths(nowMs: number = Date.now(), count = 24): string[] {
  const now = vnMonthOf(nowMs);
  return Array.from({ length: count }, (_, i) => addMonths(now, -i));
}

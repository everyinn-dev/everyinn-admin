/**
 * HK-1 BFF helpers for `/api/housekeeping/**` and `PUT /api/bookings/:id/housekeeping`: pure body / query whitelists
 * (unit-tested). Booking Core owns the rules (states, rates, pay); the BFF only forwards what each role may send and
 * fills the housekeeper's name from the Admin account (see housekeepingRoutes.ts).
 */
import { BffInputError } from "./partnerBff.ts";

type Json = Record<string, unknown>;

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const BOOKING_ID = /^[A-Za-z0-9._:-]{3,64}$/;
export const ENTRY_ID_RE = /^[A-Za-z0-9._:-]{3,80}$/;
export const EXTRA_KINDS = ["corridor", "assist", "other"] as const;

const int = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) ? v : typeof v === "string" && /^\d{1,12}$/.test(v) ? Number(v) : undefined);
const date = (v: unknown, label: string): string => {
  if (typeof v !== "string" || !DATE.test(v)) throw new BffInputError(`${label} không hợp lệ.`);
  return v;
};
const version = (v: unknown, min = 0): number => {
  const n = int(v);
  if (n === undefined || n < min) throw new BffInputError("Thiếu phiên bản (expectedVersion).");
  return n;
};

/** housekeeperId: a positive id, or null (= unassign). undefined → error. */
export function housekeeperIdOf(v: unknown): number | null {
  if (v === null) return null;
  const n = int(v);
  if (n === undefined || n < 1) throw new BffInputError("Vui lòng chọn người dọn.");
  return n;
}

export function assignBody(body: Json): { expectedVersion: number; housekeeperId: number | null } {
  return { expectedVersion: version(body.expectedVersion), housekeeperId: housekeeperIdOf(body.housekeeperId) };
}

export function bulkAssignBody(body: Json): { items: { bookingId: string; expectedVersion: number }[]; housekeeperId: number | null } {
  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length < 1 || items.length > 30) throw new BffInputError("Chọn từ 1 đến 30 đơn để phân công.");
  return {
    items: items.map((raw, i) => {
      const it = (raw ?? {}) as Json;
      if (typeof it.bookingId !== "string" || !BOOKING_ID.test(it.bookingId)) throw new BffInputError(`Đơn thứ ${i + 1} không hợp lệ.`);
      return { bookingId: it.bookingId, expectedVersion: version(it.expectedVersion) };
    }),
    housekeeperId: housekeeperIdOf(body.housekeeperId),
  };
}

function minutesOf(v: unknown): number {
  const n = int(v);
  if (n === undefined || n < 30 || n > 720 || n % 30 !== 0) throw new BffInputError("Số giờ phát sinh từ 0,5 đến 12 giờ, theo bước 0,5 giờ.");
  return n;
}
function kindOf(v: unknown): (typeof EXTRA_KINDS)[number] {
  if (typeof v !== "string" || !(EXTRA_KINDS as readonly string[]).includes(v)) throw new BffInputError("Vui lòng chọn loại công việc.");
  return v as (typeof EXTRA_KINDS)[number];
}
const note = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : undefined);

export function extraCreateBody(body: Json): { housekeeperId: number; workDate: string; minutes: number; kind: string; note?: string } {
  const housekeeperId = housekeeperIdOf(body.housekeeperId);
  if (housekeeperId === null) throw new BffInputError("Vui lòng chọn người dọn.");
  const kind = kindOf(body.kind);
  const n = note(body.note);
  if (kind === "other" && !n) throw new BffInputError("Vui lòng ghi chú công việc phát sinh.");
  return { housekeeperId, workDate: date(body.workDate, "Ngày làm"), minutes: minutesOf(body.minutes), kind, ...(n ? { note: n } : {}) };
}

export function extraPatchBody(body: Json): Json {
  const out: Json = { expectedVersion: version(body.expectedVersion, 1) };
  if (body.workDate !== undefined) out.workDate = date(body.workDate, "Ngày làm");
  if (body.minutes !== undefined) out.minutes = minutesOf(body.minutes);
  if (body.kind !== undefined) out.kind = kindOf(body.kind);
  if (body.note !== undefined) out.note = note(body.note) ?? null;
  return out;
}

export function rateBody(body: Json): { effectiveFrom: string; hourlyRate: number } {
  const rate = int(body.hourlyRate);
  if (rate === undefined || rate < 0 || rate > 10_000_000) throw new BffInputError("Đơn giá không hợp lệ.");
  return { effectiveFrom: date(body.effectiveFrom, "Ngày áp dụng"), hourlyRate: rate };
}

/** GET query whitelists. `staff` = manager screens (filters allowed); a housekeeper never sends housekeeperId. */
export function tasksQuery(p: URLSearchParams, opts: { staff: boolean }): Record<string, string | undefined> {
  const pick = (k: string) => (DATE.test(p.get(k) ?? "") ? p.get(k)! : undefined);
  return {
    from: pick("from"),
    to: pick("to"),
    housekeeperId: opts.staff && /^(all|\d{1,12})$/.test(p.get("housekeeperId") ?? "") ? p.get("housekeeperId")! : undefined,
    unassigned: opts.staff && p.get("unassigned") === "1" ? "1" : undefined,
    propertyId: opts.staff && /^[a-z0-9-]{1,64}$/.test(p.get("propertyId") ?? "") ? p.get("propertyId")! : undefined,
  };
}

export function reportQuery(p: URLSearchParams, opts: { staff: boolean }): Record<string, string | undefined> {
  return {
    month: MONTH.test(p.get("month") ?? "") ? p.get("month")! : undefined,
    housekeeperId: opts.staff && /^(all|\d{1,12})$/.test(p.get("housekeeperId") ?? "") ? p.get("housekeeperId")! : undefined,
  };
}

export function extrasQuery(p: URLSearchParams): Record<string, string | undefined> {
  const pick = (k: string) => (DATE.test(p.get(k) ?? "") ? p.get(k)! : undefined);
  return { from: pick("from"), to: pick("to"), housekeeperId: /^(all|\d{1,12})$/.test(p.get("housekeeperId") ?? "") ? p.get("housekeeperId")! : undefined };
}

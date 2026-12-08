/**
 * PTN-2/3 BFF helpers shared by the partner portal routes (`/api/partner/**`) and the staff review routes
 * (`/api/partner-requests/**`). Pure body/query whitelists (unit-tested) + the best-effort Telegram nudge.
 *
 * Booking Core is the authority: prices, the 5% fee, the commission, availability and the request lifecycle are
 * all computed there. These helpers only forward the fields each role may send.
 */
import { agentCore } from "./cores.ts";
import { defaultIncomeRange, incomeRangeError } from "./partnerIncome.ts";
import type { Staff } from "@/types";

type Json = Record<string, unknown>;

const BOOKING_TYPES = ["hourly", "overnight", "dayuse"] as const;
const ROOM_CLASSES = ["haven", "signature", "premier"] as const;
const PROPERTY_RE = /^[a-z0-9-]{1,64}$/;
const ROOM_RE = /^[a-z]{3,8}-(\d{3}|pre\d{2})$/;
export const REQUEST_ID_RE = /^[A-Za-z0-9._:-]{3,80}$/;
export const REQUEST_STATUS_FILTERS = ["all", "open", "closed", "pending", "reviewing", "approved", "rejected", "cancelled", "expired"] as const;
export const REJECT_CODES = ["no_room", "price_time", "guest_unconfirmed", "other"] as const;

export class BffInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BffInputError";
  }
}

const iso = (v: unknown, field: string): string => {
  const d = new Date(String(v ?? ""));
  if (!v || Number.isNaN(d.getTime())) throw new BffInputError(`Thời gian ${field} không hợp lệ.`);
  return d.toISOString();
};
const int = (v: unknown, min: number, max: number): number | undefined => {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
};
const str = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
};
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined);
const defined = (o: Json): Json => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

function stay(body: Json): Json {
  const checkinAt = iso(body.checkinAt, "nhận phòng");
  const checkoutAt = iso(body.checkoutAt, "trả phòng");
  if (Date.parse(checkoutAt) <= Date.parse(checkinAt)) throw new BffInputError("Thời gian trả phòng phải sau thời gian nhận phòng.");
  return {
    checkinAt,
    checkoutAt,
    numGuests: int(body.numGuests, 1, 20),
    earlyCheckinHours: int(body.earlyCheckinHours, 0, 24),
    lateCheckoutHours: int(body.lateCheckoutHours, 0, 24),
  };
}

function segments(v: unknown): Json[] | undefined {
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v) || v.length < 2 || v.length > 4) throw new BffInputError("Ghép phòng cần từ 2 đến 4 chặng.");
  return v.map((s, i) => {
    const seg = (s ?? {}) as Json;
    const roomId = String(seg.roomId ?? "");
    if (!ROOM_RE.test(roomId)) throw new BffInputError(`Chặng ${i + 1}: phòng không hợp lệ.`);
    return { roomId, checkinAt: iso(seg.checkinAt, `chặng ${i + 1}`), checkoutAt: iso(seg.checkoutAt, `chặng ${i + 1}`) };
  });
}

/** Partner availability search: list price only (no promotion / voucher / phone / custom price — Core enforces too). */
export function partnerSearchBody(body: Json): Json {
  const bookingType = oneOf(body.bookingType, BOOKING_TYPES);
  if (!bookingType) throw new BffInputError("Vui lòng chọn loại hình: Theo Giờ, Qua Đêm hoặc Theo Ngày.");
  return defined({
    bookingType,
    ...stay(body),
    roomClass: oneOf(body.roomClass, ROOM_CLASSES),
    propertyId: typeof body.propertyId === "string" && PROPERTY_RE.test(body.propertyId) ? body.propertyId : undefined,
  });
}

/** Split-stay planner (SPL-1) — same body for staff and partner; day-use only, one property. */
export function splitStayBody(body: Json): Json {
  const propertyId = typeof body.propertyId === "string" && PROPERTY_RE.test(body.propertyId) ? body.propertyId : undefined;
  if (!propertyId) throw new BffInputError("Vui lòng chọn cơ sở để tìm phương án ghép phòng.");
  return defined({
    propertyId,
    bookingType: "dayuse",
    ...stay(body),
    roomClass: oneOf(body.roomClass, ROOM_CLASSES),
    maxMoves: int(body.maxMoves, 1, 3),
    segments: segments(body.segments),
  });
}

function guest(v: unknown, required: boolean): Json | undefined {
  if (v === undefined && !required) return undefined;
  const g = (v ?? {}) as Json;
  const name = str(g.name, 120);
  if (!name) throw new BffInputError("Vui lòng nhập tên khách.");
  return defined({ name, phone: str(g.phone, 20), instagram: str(g.instagram, 100), facebook: str(g.facebook, 100), zalo: str(g.zalo, 100) });
}

/** A one-room request (roomId + bookingType) or a split stay (segments + propertyId). */
function draft(body: Json, guestRequired: boolean): Json {
  const segs = segments(body.segments);
  const roomId = typeof body.roomId === "string" && ROOM_RE.test(body.roomId) ? body.roomId : undefined;
  if (!segs && !roomId && guestRequired) throw new BffInputError("Vui lòng chọn phòng.");
  return defined({
    roomId: segs ? undefined : roomId,
    bookingType: segs ? "dayuse" : oneOf(body.bookingType, BOOKING_TYPES),
    propertyId: segs && typeof body.propertyId === "string" && PROPERTY_RE.test(body.propertyId) ? body.propertyId : undefined,
    segments: segs,
    guest: guest(body.guest, guestRequired),
    note: typeof body.note === "string" ? body.note.trim().slice(0, 1000) : undefined,
  });
}

/** POST /api/partner/booking-requests → Core create (expectedGuestTotal = what the partner saw → 409 PRICE_CHANGED). */
export function createRequestBody(body: Json): Json {
  const out = { ...draft(body, true), ...stay(body) };
  const expected = int(body.expectedGuestTotal, 0, 10_000_000_000);
  return defined({ ...out, expectedGuestTotal: expected });
}

/** PATCH /api/partner-requests/:id (manager edit) — only the fields sent; times only together. */
export function patchRequestBody(body: Json): Json {
  const expectedVersion = int(body.expectedVersion, 0, 1_000_000);
  if (expectedVersion === undefined) throw new BffInputError("Thiếu phiên bản (expectedVersion).");
  const hasTimes = body.checkinAt !== undefined || body.checkoutAt !== undefined;
  return defined({
    expectedVersion,
    ...draft(body, false),
    ...(hasTimes ? stay(body) : { numGuests: int(body.numGuests, 1, 20) }),
  });
}

export function approveBody(body: Json): Json {
  const expectedVersion = int(body.expectedVersion, 0, 1_000_000);
  if (expectedVersion === undefined) throw new BffInputError("Thiếu phiên bản (expectedVersion).");
  return defined({ expectedVersion, status: oneOf(body.status, ["confirmed", "pending"] as const), closingNote: str(body.closingNote, 2000) });
}

export function rejectBody(body: Json): Json {
  const expectedVersion = int(body.expectedVersion, 0, 1_000_000);
  if (expectedVersion === undefined) throw new BffInputError("Thiếu phiên bản (expectedVersion).");
  const reasonCode = oneOf(body.reasonCode, REJECT_CODES);
  if (!reasonCode) throw new BffInputError("Vui lòng chọn lý do từ chối.");
  const reason = str(body.reason, 300);
  if (reasonCode === "other" && !reason) throw new BffInputError("Vui lòng nhập lý do từ chối.");
  return defined({ expectedVersion, reasonCode, reason });
}

/** GET list query: status filter, keyset `before`, staff-only `partnerId`. */
export function listQuery(params: URLSearchParams, opts: { staff: boolean }): Record<string, string | undefined> {
  const status = oneOf(params.get("status") ?? "all", REQUEST_STATUS_FILTERS) ?? "all";
  const before = params.get("before");
  const partnerId = params.get("partnerId");
  return {
    status,
    before: before && before.length <= 120 ? before : undefined,
    partnerId: opts.staff && partnerId && /^\d{1,12}$/.test(partnerId) ? partnerId : undefined,
    limit: "30",
  };
}

/**
 * PTN-L `GET /api/partner/commissions?from=YYYY-MM&to=YYYY-MM` → Core query. Missing months default to the last 3
 * months (VN time); invalid months or a span over 12 months → 400. Never forwards a partnerId: Core forces the
 * partner's own id from the actor headers.
 */
export function incomeQuery(params: URLSearchParams, nowMs: number = Date.now()): { from: string; to: string } {
  const def = defaultIncomeRange(nowMs);
  const from = params.get("from") || def.from;
  const to = params.get("to") || (params.get("from") ? from : def.to);
  const error = incomeRangeError(from, to);
  if (error) throw new BffInputError(error);
  return { from, to };
}

/**
 * After a write, move the Telegram card now (agent-core AdminApi). Best effort with a short timeout: the agent-core
 * cron reconciler converges within a minute anyway, so a failure here is logged and never fails the user's action.
 */
export async function nudgeTelegramCard(principal: Pick<Staff, "id" | "role" | "full_name">, requestId: string): Promise<void> {
  try {
    await agentCore.post(`/internal/v1/partner-requests/${encodeURIComponent(requestId)}/sync`, { staff: principal, timeoutMs: 2500, maxAttempts: 1 });
  } catch (err) {
    console.warn(JSON.stringify({ worker: "everyinn-admin", event: "partner_request.nudge_failed", requestId, error: String((err as Error)?.message ?? err).slice(0, 160) }));
  }
}

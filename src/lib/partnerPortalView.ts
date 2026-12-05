/**
 * PTN-3 partner portal pure helpers: "what changed since I last looked" (nav badge), the "Gửi lại" prefill carried in
 * the query string (search criteria only — never the guest's name or contact), and the request timeline.
 */
import type { BookingRequest, RequestStatus } from "./partnerRequests.ts";
import type { StayBookingType } from "./splitStayView.ts";
import { addDaysToDate, vnDateOf } from "./vnTime.ts";

// ── seen statuses (localStorage, per partner) ───────────────────────────────

export type SeenMap = Record<string, RequestStatus>;

export const seenStorageKey = (partnerId: number | string) => `ei.partner.seen.v1:${partnerId}`;
const SEEN_MAX = 200;

/** Requests whose status moved since the partner last opened them. A request never recorded is not "changed". */
export function changedRequestIds(seen: SeenMap, list: Pick<BookingRequest, "id" | "status">[]): string[] {
  return list.filter((r) => seen[r.id] !== undefined && seen[r.id] !== r.status).map((r) => r.id);
}

/** Record a baseline for requests not seen before (first load, or created from this device), keep the rest. */
export function withBaseline(seen: SeenMap, list: Pick<BookingRequest, "id" | "status">[]): SeenMap {
  const out: SeenMap = { ...seen };
  for (const r of list) if (out[r.id] === undefined) out[r.id] = r.status;
  const keys = Object.keys(out);
  // bounded: drop the oldest entries (insertion order) so the key never grows without limit
  for (const k of keys.slice(0, Math.max(0, keys.length - SEEN_MAX))) delete out[k];
  return out;
}

export function markSeen(seen: SeenMap, r: Pick<BookingRequest, "id" | "status">): SeenMap {
  return { ...seen, [r.id]: r.status };
}

export function parseSeen(raw: string | null | undefined): SeenMap {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, s]) => typeof s === "string")) as SeenMap;
  } catch {
    return {};
  }
}

// ── "Gửi lại" prefill ───────────────────────────────────────────────────────

export interface PartnerSearchPrefill {
  bookingType: StayBookingType;
  date: string;
  hour?: number;
  durationHours?: number;
  startHour?: number;
  nights?: number;
  earlyCheckinHours?: number;
  lateCheckoutHours?: number;
  numGuests?: number;
  roomClass?: string;
  propertyId?: string;
}

const HOUR_MS = 3_600_000;
const vnHourOf = (iso: string) => Number(new Date(Date.parse(iso) + 7 * HOUR_MS).toISOString().slice(11, 13));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / (24 * HOUR_MS));

/** Search criteria of a request, as the partner search form reads them (inverse of stayInstants). */
export function prefillFromRequest(
  r: Pick<BookingRequest, "bookingType" | "checkinAt" | "checkoutAt" | "numGuests" | "earlyCheckinHours" | "lateCheckoutHours" | "propertyId" | "segments">,
): PartnerSearchPrefill {
  const early = Math.max(0, r.earlyCheckinHours ?? 0);
  const late = Math.max(0, r.lateCheckoutHours ?? 0);
  const base = {
    numGuests: r.numGuests,
    roomClass: r.segments.length === 1 ? r.segments[0]?.room.roomClass : undefined,
    propertyId: r.propertyId || undefined,
  };
  const inDate = vnDateOf(r.checkinAt);
  if (r.bookingType === "hourly") {
    const durationHours = Math.max(1, Math.round((Date.parse(r.checkoutAt) - Date.parse(r.checkinAt)) / HOUR_MS));
    return { ...base, bookingType: "hourly", date: inDate, hour: vnHourOf(r.checkinAt), durationHours };
  }
  if (r.bookingType === "overnight") {
    let h = vnHourOf(r.checkinAt);
    let date = inDate;
    if (h < 12) {
      // a 24:00 shift starts on the next calendar day
      h += 24;
      date = addDaysToDate(inDate, -1);
    }
    return { ...base, bookingType: "overnight", date, startHour: h + early, earlyCheckinHours: early, lateCheckoutHours: late };
  }
  const nights = Math.max(1, daysBetween(inDate, vnDateOf(r.checkoutAt)));
  return { ...base, bookingType: "dayuse", date: inDate, nights, earlyCheckinHours: early, lateCheckoutHours: late };
}

const KEYS: Record<keyof PartnerSearchPrefill, string> = {
  bookingType: "type",
  date: "date",
  hour: "hour",
  durationHours: "dur",
  startHour: "start",
  nights: "nights",
  earlyCheckinHours: "early",
  lateCheckoutHours: "late",
  numGuests: "guests",
  roomClass: "class",
  propertyId: "prop",
};

export function prefillToQuery(p: PartnerSearchPrefill): string {
  const q = new URLSearchParams();
  for (const [k, name] of Object.entries(KEYS) as [keyof PartnerSearchPrefill, string][]) {
    const v = p[k];
    if (v !== undefined && v !== null && v !== "") q.set(name, String(v));
  }
  return q.toString();
}

/** Read and validate a prefill query; anything malformed is dropped (the form keeps its default). */
export function prefillFromQuery(params: URLSearchParams): PartnerSearchPrefill | null {
  const type = params.get("type");
  const date = params.get("date") ?? "";
  if (type !== "hourly" && type !== "overnight" && type !== "dayuse") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const num = (name: string, min: number, max: number) => {
    const raw = params.get(name);
    if (raw === null || raw === "") return undefined;
    const n = Number(raw);
    return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
  };
  const cls = params.get("class");
  const prop = params.get("prop");
  return {
    bookingType: type,
    date,
    hour: num("hour", 0, 23.5),
    durationHours: num("dur", 1, 12),
    startHour: num("start", 21, 24),
    nights: num("nights", 1, 30),
    earlyCheckinHours: num("early", 0, 12),
    lateCheckoutHours: num("late", 0, 12),
    numGuests: num("guests", 1, 20),
    roomClass: cls && /^(haven|signature|premier)$/.test(cls) ? cls : undefined,
    propertyId: prop && /^[a-z0-9-]{1,64}$/.test(prop) ? prop : undefined,
  };
}

// ── timeline ────────────────────────────────────────────────────────────────

export interface TimelineStep {
  key: "sent" | "reviewing" | "result";
  label: string;
  at: string | null;
  by: string | null;
  state: "done" | "current" | "todo";
  tone: "emerald" | "sky" | "amber" | "rose" | "slate";
}

const RESULT_LABEL: Partial<Record<RequestStatus, string>> = {
  approved: "Tạo đơn thành công",
  rejected: "Bị từ chối",
  cancelled: "Bạn đã huỷ yêu cầu",
  expired: "Hết hạn — chưa được xử lý kịp",
};

const VIA_LABEL: Record<string, string> = { telegram: "qua Telegram", admin: "trên web", partner: "", system: "tự động" };

/** gửi → đang xử lý → kết quả, with who and when where Core knows it. */
export function requestTimeline(r: Pick<BookingRequest, "status" | "createdAt" | "review" | "decision" | "partner">): TimelineStep[] {
  const closed = r.status !== "pending" && r.status !== "reviewing";
  const reviewedAt = r.review?.at ?? null;
  const sent: TimelineStep = { key: "sent", label: "Đã gửi yêu cầu", at: r.createdAt, by: r.partner?.name ?? null, state: "done", tone: "emerald" };
  const reviewing: TimelineStep = {
    key: "reviewing",
    label: "Chủ nhà đang xử lý",
    at: reviewedAt,
    by: r.review?.by?.name ?? null,
    state: r.status === "reviewing" ? "current" : reviewedAt || r.status === "approved" ? "done" : "todo",
    tone: "sky",
  };
  const d = r.decision;
  const via = d?.via ? VIA_LABEL[d.via] ?? "" : "";
  const result: TimelineStep = closed
    ? {
        key: "result",
        label: RESULT_LABEL[r.status] ?? r.status,
        at: d?.at ?? null,
        by: d?.by?.name ? `${d.by.name}${via ? ` (${via})` : ""}` : via || null,
        state: "done",
        tone: r.status === "approved" ? "emerald" : r.status === "rejected" ? "rose" : "slate",
      }
    : { key: "result", label: "Kết quả", at: null, by: null, state: "todo", tone: "slate" };
  return [sent, reviewing, result];
}

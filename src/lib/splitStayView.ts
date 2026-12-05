/**
 * SPL-1 / PTN-2 pure view helpers shared by the partner portal and the staff "Tìm & Đặt Phòng" screen:
 * stay instants in VN time (UTC+7, never the browser zone), split-stay plan summaries, partner amounts, money / time
 * formatting. No React, so Node tests cover it. Booking Core stays the authority for prices and availability.
 */
import type { PartnerAmounts } from "./partnerRequests.ts";
import { vnInstant } from "./vnTime.ts";

export type { PartnerAmounts };

export type StayBookingType = "hourly" | "overnight" | "dayuse";

export interface SplitStayRoom {
  id: string;
  propertyId?: string;
  roomNumber: string;
  name: string;
  roomClass: string;
  maxGuests: number;
}

export interface SplitStaySegment {
  index: number;
  room: SplitStayRoom;
  checkinAt: string;
  checkoutAt: string;
  nights: number;
  price: { subtotal: number; earlyCheckinHours: number; lateCheckoutHours: number; nightly: { date: string; price: number }[] };
  partnerPricing?: PartnerAmounts;
}

export interface SplitStayPlan {
  rank: number;
  kind: "same_class" | "mixed_class";
  moves: number;
  classChanges: number;
  moveSummary: { at: string; date: string; fromRoomId: string; toRoomId: string }[];
  segments: SplitStaySegment[];
  totals: { nights: number; subtotal: number; partnerPricing?: PartnerAmounts };
}

export interface SplitStayResult {
  propertyId: string;
  checkinAt: string;
  checkoutAt: string;
  numGuests: number;
  computedAt: string;
  mode: "plan" | "validate";
  continuousAvailable?: number;
  continuousRoomIds?: string[];
  plans: SplitStayPlan[];
}

/** Below this many rooms free for the whole stay the UI suggests a split ("có thể ghép phòng"). */
export const SPLIT_HINT_THRESHOLD = 3;

// ── stay instants ───────────────────────────────────────────────────────────

export interface StayInput {
  bookingType: StayBookingType;
  /** check-in business date, YYYY-MM-DD (overnight: the evening the shift starts) */
  date: string;
  /** hourly: check-in hour (may be fractional for 30-minute slots) */
  hour?: number;
  /** hourly: combo length in hours */
  durationHours?: number;
  /** overnight: shift start 21–24 */
  startHour?: number;
  /** dayuse: nights */
  nights?: number;
  earlyCheckinHours?: number;
  lateCheckoutHours?: number;
}

export interface StayInstants {
  checkinAt: Date;
  checkoutAt: Date;
  earlyCheckinHours: number;
  lateCheckoutHours: number;
}

/** Same rules as the staff search: hourly = hour + combo; overnight = shift start − early → +12h + late; day-use 15:00 − early → 12:00 + late after N nights. */
export function stayInstants(s: StayInput): StayInstants {
  const nonNeg = (v: number | undefined) => Math.max(0, Math.round(Number(v) || 0));
  if (s.bookingType === "hourly") {
    const hour = Number(s.hour ?? 14);
    const checkinAt = vnInstant(s.date, hour);
    return { checkinAt, checkoutAt: new Date(checkinAt.getTime() + Math.max(1, Number(s.durationHours) || 3) * 3_600_000), earlyCheckinHours: 0, lateCheckoutHours: 0 };
  }
  if (s.bookingType === "overnight") {
    const start = Number(s.startHour ?? 22);
    const early = Math.min(Math.max(0, start - 21), nonNeg(s.earlyCheckinHours));
    const late = nonNeg(s.lateCheckoutHours);
    return { checkinAt: vnInstant(s.date, start - early), checkoutAt: vnInstant(s.date, start + 12 + late), earlyCheckinHours: early, lateCheckoutHours: late };
  }
  const early = nonNeg(s.earlyCheckinHours);
  const late = nonNeg(s.lateCheckoutHours);
  const nights = Math.max(1, nonNeg(s.nights) || 1);
  return { checkinAt: vnInstant(s.date, 15 - early), checkoutAt: vnInstant(s.date, 12 + late, 0, nights), earlyCheckinHours: early, lateCheckoutHours: late };
}

/** "Cho phép ghép phòng" applies to Theo Ngày stays of 2+ nights only. */
export function splitStayEligible(bookingType: StayBookingType, nights: number): boolean {
  return bookingType === "dayuse" && nights >= 2;
}

export function showSplitHint(result: Pick<SplitStayResult, "continuousAvailable"> | null | undefined): boolean {
  return typeof result?.continuousAvailable === "number" && result.continuousAvailable < SPLIT_HINT_THRESHOLD;
}

// ── plans ───────────────────────────────────────────────────────────────────

export function sumPartnerAmounts(list: (PartnerAmounts | undefined | null)[]): PartnerAmounts | null {
  const xs = list.filter((x): x is PartnerAmounts => !!x);
  if (xs.length === 0 || xs.length !== list.length) return null;
  return {
    listPrice: xs.reduce((a, x) => a + x.listPrice, 0),
    serviceFeeBps: xs[0]!.serviceFeeBps,
    serviceFee: xs.reduce((a, x) => a + x.serviceFee, 0),
    guestTotal: xs.reduce((a, x) => a + x.guestTotal, 0),
    commissionBps: xs[0]!.commissionBps,
    commission: xs.reduce((a, x) => a + x.commission, 0),
  };
}

/** Partner amounts of a plan: Core's totals when present, else the segments' amounts added up (Core rounds per segment). */
export function planPartnerAmounts(plan: SplitStayPlan): PartnerAmounts | null {
  return plan.totals.partnerPricing ?? sumPartnerAmounts(plan.segments.map((s) => s.partnerPricing));
}

/** The `segments` body of a request / validate call for this plan. */
export function planSegmentsBody(plan: Pick<SplitStayPlan, "segments">): { roomId: string; checkinAt: string; checkoutAt: string }[] {
  return plan.segments.map((s) => ({ roomId: s.room.id, checkinAt: s.checkinAt, checkoutAt: s.checkoutAt }));
}

export function planKindLabel(plan: Pick<SplitStayPlan, "kind">): string {
  return plan.kind === "same_class" ? "Cùng hạng" : "Đổi hạng";
}

const roomLabel = (r: SplitStayRoom) => r.name || r.roomNumber || r.id;

/** Plain-text plan for staff to paste into a chat with the guest (no PII: rooms, times, prices only). */
export function planCopyText(plan: SplitStayPlan, opts: { branch?: string; classLabel?: (c: string) => string } = {}): string {
  const cls = opts.classLabel ?? ((c: string) => c);
  const lines = [`Phương án ghép phòng ${plan.rank}${opts.branch ? ` · ${opts.branch}` : ""} (${planKindLabel(plan)}, đổi phòng ${plan.moves} lần):`];
  for (const s of plan.segments) {
    lines.push(`${s.index + 1}. ${roomLabel(s.room)} (${cls(s.room.roomClass)}) · ${formatVnShort(s.checkinAt)} → ${formatVnShort(s.checkoutAt)} · ${s.nights} đêm · ${formatVnd(s.price.subtotal)}`);
  }
  for (const m of plan.moveSummary) lines.push(`↪ Chuyển phòng lúc ${formatVnShort(m.at)}`);
  lines.push(`Tổng ${plan.totals.nights} đêm: ${formatVnd(plan.totals.subtotal)}`);
  return lines.join("\n");
}

// ── formatting (VN time without the browser zone) ───────────────────────────

export function formatVnd(n: number | null | undefined): string {
  return `${Math.round(Number(n) || 0).toLocaleString("vi-VN")}đ`;
}

const vnParts = (iso: string) => {
  const s = new Date(Date.parse(iso) + 7 * 3_600_000).toISOString();
  return { y: s.slice(0, 4), mo: s.slice(5, 7), d: s.slice(8, 10), hm: s.slice(11, 16) };
};

/** "14:00 05/12" in VN time. */
export function formatVnShort(iso: string): string {
  if (!Number.isFinite(Date.parse(iso))) return "";
  const p = vnParts(iso);
  return `${p.hm} ${p.d}/${p.mo}`;
}

/** "14:00 05/12/2026" in VN time. */
export function formatVnLong(iso: string | null | undefined): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "";
  const p = vnParts(iso);
  return `${p.hm} ${p.d}/${p.mo}/${p.y}`;
}
